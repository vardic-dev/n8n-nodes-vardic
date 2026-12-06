import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type IHttpRequestMethods,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';
import { verifySignature } from './signature';

const BASE_URL = 'https://api.vardic.dev';

const EVENT_TYPES = [
	'vehicle.mot_due',
	'vehicle.mot_expired',
	'vehicle.mot_test_recorded',
	'vehicle.tax_due',
	'vehicle.tax_expired',
	'company.accounts_overdue',
	'company.charge_created',
	'company.charge_satisfied',
	'company.confirmation_statement_overdue',
	'company.filing',
	'company.insolvency_case',
	'company.insolvency_notice',
	'company.risk_changed',
	'company.status_changed',
	'sanctions.match_added',
	'sanctions.match_removed',
];

type Hook = IHookFunctions | IWebhookFunctions;

async function api(
	ctx: Hook,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	const res = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'vardicApi', {
		method,
		url: `${BASE_URL}${path}`,
		body,
		json: true,
	})) as IDataObject | string | undefined;
	return res && typeof res === 'object' ? res : {};
}

async function readSecret(ctx: Hook): Promise<string> {
	const credentials = await ctx.getCredentials('vardicApi');
	const entered = String(credentials.webhookSecret ?? '').trim();
	if (entered) return entered;
	const account = await api(ctx, 'GET', '/v1/account');
	return String((account.data as IDataObject | undefined)?.webhookSecret ?? '');
}

export class VardicTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Vardic Trigger',
		name: 'vardicTrigger',
		icon: { light: 'file:../../icons/vardic.svg', dark: 'file:../../icons/vardic.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["watchType"]}}',
		description: 'Starts a workflow when Vardic monitoring sends a signed event',
		defaults: { name: 'Vardic Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'vardicApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'Watches need a live Vardic key (vd_live_). To try the trigger with a sandbox key, set Setup to "I Already Created the Watch" and use "Send a test event" from your Vardic account.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Setup',
				name: 'setup',
				type: 'options',
				options: [
					{
						name: 'Create the Watch for Me',
						value: 'create',
						description: 'Creates a watch when the workflow is activated and removes it when it is deactivated',
					},
					{
						name: 'I Already Created the Watch',
						value: 'existing',
						description: 'Only receive events. Point your watch at this node’s webhook URL.',
					},
				],
				default: 'create',
			},
			{
				displayName: 'Watch',
				name: 'watchType',
				type: 'options',
				displayOptions: { show: { setup: ['create'] } },
				options: [
					{ name: 'Company (Changes and Insolvency Notices)', value: 'company' },
					{ name: 'Sanctions (a Name to Monitor)', value: 'sanctions' },
					{ name: 'Vehicle (MOT and Tax Expiry)', value: 'vehicle' },
				],
				default: 'vehicle',
			},
			{
				displayName: 'Registration',
				name: 'registration',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. AB12CDE',
				displayOptions: { show: { setup: ['create'], watchType: ['vehicle'] } },
			},
			{
				displayName: 'Days Before Expiry',
				name: 'daysBefore',
				type: 'string',
				default: '30,7,1',
				description: 'Comma-separated days before MOT or tax expiry when an event is sent',
				displayOptions: { show: { setup: ['create'], watchType: ['vehicle'] } },
			},
			{
				displayName: 'Company Number',
				name: 'companyNumber',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. 00445790',
				displayOptions: { show: { setup: ['create'], watchType: ['company'] } },
			},
			{
				displayName: 'Name',
				name: 'sanctionsName',
				type: 'string',
				required: true,
				default: '',
				description: 'A person or organisation to monitor against the sanctions lists',
				displayOptions: { show: { setup: ['create'], watchType: ['sanctions'] } },
			},
			{
				displayName: 'Name Type',
				name: 'sanctionsType',
				type: 'options',
				options: [
					{ name: 'Any', value: 'any' },
					{ name: 'Entity', value: 'entity' },
					{ name: 'Individual', value: 'individual' },
				],
				default: 'any',
				displayOptions: { show: { setup: ['create'], watchType: ['sanctions'] } },
			},
			{
				displayName: 'Country',
				name: 'sanctionsCountry',
				type: 'string',
				default: '',
				placeholder: 'e.g. RU',
				description: 'Optional ISO 3166 two-letter code',
				displayOptions: { show: { setup: ['create'], watchType: ['sanctions'] } },
			},
			{
				displayName: 'Only These Events',
				name: 'events',
				type: 'multiOptions',
				options: EVENT_TYPES.map((e) => ({ name: e, value: e })),
				default: [],
				description: 'Leave empty to start the workflow for every event type',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (this.getNodeParameter('setup') === 'existing') return Boolean(data.secret);
				if (!data.watchId) return false;
				try {
					const res = await api(this, 'GET', '/v1/watches');
					const list = (res.data ?? []) as IDataObject[];
					return list.some((w) => w.id === data.watchId && w.url === this.getNodeWebhookUrl('default'));
				} catch (error) {
					this.logger.warn(`Vardic: could not list watches: ${(error as Error).message}`);
					return false;
				}
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				data.secret = await readSecret(this);
				if (this.getNodeParameter('setup') === 'existing') return true;

				const body: IDataObject = { url: this.getNodeWebhookUrl('default') };
				const watchType = this.getNodeParameter('watchType') as string;
				if (watchType === 'vehicle') {
					body.registration = this.getNodeParameter('registration');
					const days = String(this.getNodeParameter('daysBefore', '30,7,1'))
						.split(',')
						.map((d) => parseInt(d.trim(), 10))
						.filter((d) => Number.isInteger(d) && d >= 0);
					if (days.length) body.daysBefore = days;
				} else if (watchType === 'company') {
					body.companyNumber = this.getNodeParameter('companyNumber');
				} else {
					const sanctions: IDataObject = {
						name: this.getNodeParameter('sanctionsName'),
						type: this.getNodeParameter('sanctionsType'),
					};
					const country = String(this.getNodeParameter('sanctionsCountry', ''));
					if (country) sanctions.country = country;
					body.sanctions = sanctions;
				}
				const res = await api(this, 'POST', '/v1/watches', body);
				const id = (res.data as IDataObject | undefined)?.id;
				if (!id) return false;
				data.watchId = String(id);
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.watchId) {
					try {
						await api(this, 'DELETE', `/v1/watches/${encodeURIComponent(String(data.watchId))}`);
					} catch (error) {
						// The watch may already be gone; nothing else to clean up.
						this.logger.warn(`Vardic: could not delete watch: ${(error as Error).message}`);
					}
				}
				delete data.watchId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const res = this.getResponseObject();
		const reject = (): IWebhookResponseData => {
			res.status(401).json({ error: 'invalid signature' });
			return { noWebhookResponse: true };
		};

		const data = this.getWorkflowStaticData('node');
		let secret = String(data.secret ?? '');
		if (!secret) {
			try {
				secret = await readSecret(this);
				data.secret = secret;
			} catch {
				return reject();
			}
		}

		const header = req.headers['vardic-signature'];
		const check = verifySignature(req.rawBody, header, secret);
		if (!check.ok) return reject();

		const body = (req.body ?? {}) as IDataObject;
		const type = String(body.type ?? req.headers['vardic-event'] ?? '');
		const only = this.getNodeParameter('events', []) as string[];
		if (only.length && !only.includes(type)) {
			return { webhookResponse: { ok: true, ignored: true }, workflowData: undefined };
		}

		const payload = (body.data ?? {}) as IDataObject;
		return {
			workflowData: [
				[
					{
						json: {
							...payload,
							id: body.id,
							type,
							createdAt: body.createdAt,
							watchId: body.watchId,
							data: payload,
						},
					},
				],
			],
		};
	}
}
