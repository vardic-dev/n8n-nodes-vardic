import {
	NodeConnectionTypes,
	type IDataObject,
	type IExecuteSingleFunctions,
	type INodeExecutionData,
	type INodeProperties,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

type Json = IDataObject;

// Keeps only the fields people map into a CRM or sheet: one flat record per vehicle.
export async function trimMotAndTax(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	return items.map((item) => {
		const v = item.json as Json;
		const mot = (v.mot ?? {}) as Json;
		const tax = (v.tax ?? {}) as Json;
		return {
			json: {
				registration: v.registration as string,
				make: v.make as string,
				model: v.model as string,
				tax: {
					status: tax.status as string,
					dueDate: tax.dueDate as string,
					daysUntilDue: tax.daysUntilDue as number,
				},
				mot: {
					status: mot.status as string,
					expiryDate: mot.expiryDate as string,
					daysUntilExpiry: mot.daysUntilExpiry as number,
					latestResult: mot.latestResult as string,
				},
			},
			pairedItem: item.pairedItem,
		};
	});
}

const dataRoot = { type: 'rootProperty' as const, properties: { property: 'data' } };
const dataItems = { type: 'rootProperty' as const, properties: { property: 'data.items' } };

const resourceProp: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Company', value: 'company' },
		{ name: 'EORI', value: 'eori' },
		{ name: 'Postcode', value: 'postcode' },
		{ name: 'Sanction', value: 'sanctions' },
		{ name: 'Vehicle', value: 'vehicle' },
	],
	default: 'vehicle',
};

const operations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['vehicle'] } },
		options: [
			{
				name: 'Get MOT and Tax Status',
				value: 'motTax',
				action: 'Get MOT and tax status',
				description: 'MOT and tax status, due dates and days left, as one flat record',
				routing: {
					request: { method: 'GET', url: '=/v1/vehicles/{{encodeURIComponent($parameter.registration)}}' },
					output: { postReceive: [dataRoot, trimMotAndTax] },
				},
			},
			{
				name: 'Look Up',
				value: 'lookup',
				action: 'Look up a vehicle',
				description: 'Full DVLA vehicle record with MOT history',
				routing: {
					request: { method: 'GET', url: '=/v1/vehicles/{{encodeURIComponent($parameter.registration)}}' },
					output: { postReceive: [dataRoot] },
				},
			},
		],
		default: 'lookup',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['company'] } },
		options: [
			{
				name: 'Check',
				value: 'check',
				action: 'Check a company',
				description: 'Company status, filings, risk flags and counts from Companies House',
				routing: {
					request: { method: 'GET', url: '=/v1/companies/{{encodeURIComponent($parameter.companyNumber)}}' },
					output: { postReceive: [dataRoot] },
				},
			},
			{
				name: 'List Officers',
				value: 'officers',
				action: 'List company officers',
				description: 'Directors and secretaries, one item per officer',
				routing: {
					request: {
						method: 'GET',
						url: '=/v1/companies/{{encodeURIComponent($parameter.companyNumber)}}/officers',
					},
					output: { postReceive: [dataItems] },
				},
			},
			{
				name: 'Search',
				value: 'search',
				action: 'Search companies by name',
				description: 'Find companies by name, one item per result',
				routing: {
					request: { method: 'GET', url: '/v1/companies/search' },
					output: { postReceive: [dataItems] },
				},
			},
		],
		default: 'check',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['sanctions'] } },
		options: [
			{
				name: 'Screen a Name',
				value: 'screen',
				action: 'Screen a name against sanctions lists',
				description: 'Check a person or organisation against the UK, OFAC and EU lists',
				routing: {
					request: { method: 'POST', url: '/v1/sanctions/screen' },
					output: { postReceive: [dataRoot] },
				},
			},
		],
		default: 'screen',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['postcode'] } },
		options: [
			{
				name: 'Check',
				value: 'check',
				action: 'Check a postcode',
				description: 'Area codes, flood risk, crime and schools for a Great Britain postcode',
				routing: {
					request: { method: 'GET', url: '=/v1/postcodes/{{encodeURIComponent($parameter.postcode)}}' },
					output: { postReceive: [dataRoot] },
				},
			},
		],
		default: 'check',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['eori'] } },
		options: [
			{
				name: 'Check',
				value: 'check',
				action: 'Check an EORI number',
				description: 'Check a UK EORI number is valid',
				routing: {
					request: { method: 'GET', url: '=/v1/eori/{{encodeURIComponent($parameter.eori)}}' },
					output: { postReceive: [dataRoot] },
				},
			},
		],
		default: 'check',
	},
];

const fields: INodeProperties[] = [
	{
		displayName: 'Registration',
		name: 'registration',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. AB12CDE',
		description: 'UK registration. Spaces and case are ignored.',
		displayOptions: { show: { resource: ['vehicle'] } },
	},
	{
		displayName: 'Company Number',
		name: 'companyNumber',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 00445790',
		description: 'Companies House number. Leading zeros are added for you.',
		displayOptions: { show: { resource: ['company'], operation: ['check', 'officers'] } },
	},
	{
		displayName: 'Search Text',
		name: 'q',
		type: 'string',
		required: true,
		default: '',
		description: 'Company name, or part of it',
		displayOptions: { show: { resource: ['company'], operation: ['search'] } },
		routing: { send: { type: 'query', property: 'q' } },
	},
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		description: 'A person or an organisation, in any order',
		displayOptions: { show: { resource: ['sanctions'] } },
		routing: { send: { type: 'body', property: 'name' } },
	},
	{
		displayName: 'Postcode',
		name: 'postcode',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. SW1A 2AA',
		description: 'A postcode in Great Britain. Spaces and case are ignored.',
		displayOptions: { show: { resource: ['postcode'] } },
	},
	{
		displayName: 'EORI Number',
		name: 'eori',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. GB123456789000',
		description: 'A UK EORI number: GB and 12 or 15 digits',
		displayOptions: { show: { resource: ['eori'] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['company'], operation: ['check'] } },
		options: [
			{
				displayName: 'Include',
				name: 'include',
				type: 'string',
				default: '',
				description: 'Comma-separated extra sources, for example charity',
				routing: { send: { type: 'query', property: 'include' } },
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['company'], operation: ['officers'] } },
		options: [
			{
				displayName: 'Page',
				name: 'page',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 200 },
				default: 1,
				routing: { send: { type: 'query', property: 'page' } },
			},
			{
				displayName: 'Page Size',
				name: 'size',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 35,
				description: 'Officers per page',
				routing: { send: { type: 'query', property: 'size' } },
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['sanctions'] } },
		options: [
			{
				displayName: 'Country',
				name: 'country',
				type: 'string',
				default: '',
				placeholder: 'e.g. GB',
				description: 'ISO 3166 two-letter code. Raises the score when it matches a listed country.',
				routing: { send: { type: 'body', property: 'country' } },
			},
			{
				displayName: 'Date of Birth',
				name: 'dob',
				type: 'string',
				default: '',
				placeholder: 'e.g. 1980-06',
				description: 'YYYY, YYYY-MM or YYYY-MM-DD. A matching year raises the score.',
				routing: { send: { type: 'body', property: 'dob' } },
			},
			{
				displayName: 'Keep a Screening Record',
				name: 'record',
				type: 'boolean',
				default: false,
				description: 'Whether to keep a screening record and certificate for this check',
				routing: { send: { type: 'body', property: 'record' } },
			},
			{
				displayName: 'Lists',
				name: 'lists',
				type: 'multiOptions',
				options: [
					{ name: 'EU', value: 'eu' },
					{ name: 'OFAC Consolidated', value: 'ofac_cons' },
					{ name: 'OFAC SDN', value: 'ofac_sdn' },
					{ name: 'UK', value: 'uk' },
				],
				default: [],
				description: 'Lists to check. Leave empty to check all of them.',
				routing: { send: { type: 'body', property: 'lists' } },
			},
			{
				displayName: 'Match Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 50 },
				default: 50,
				description: 'Max number of results to return',
				routing: { send: { type: 'body', property: 'limit' } },
			},
			{
				displayName: 'Reference',
				name: 'reference',
				type: 'string',
				default: '',
				description: 'Your own reference, shown on the screening record',
				routing: { send: { type: 'body', property: 'reference' } },
			},
			{
				displayName: 'Threshold',
				name: 'threshold',
				type: 'number',
				typeOptions: { minValue: 50, maxValue: 100 },
				default: 80,
				description: 'Lowest match score returned',
				routing: { send: { type: 'body', property: 'threshold' } },
			},
			{
				displayName: 'Type',
				name: 'type',
				type: 'options',
				options: [
					{ name: 'Aircraft', value: 'aircraft' },
					{ name: 'Any', value: 'any' },
					{ name: 'Entity', value: 'entity' },
					{ name: 'Individual', value: 'individual' },
					{ name: 'Vessel', value: 'vessel' },
				],
				default: 'any',
				routing: { send: { type: 'body', property: 'type' } },
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['postcode'] } },
		options: [
			{
				displayName: 'Include',
				name: 'include',
				type: 'multiOptions',
				options: [
					{ name: 'Area Codes', value: 'areas' },
					{ name: 'Crime', value: 'crime' },
					{ name: 'Flood Risk', value: 'flood' },
					{ name: 'Schools', value: 'schools' },
				],
				default: [],
				description: 'Parts to return. Leave empty for all of them.',
				routing: {
					send: {
						type: 'query',
						property: 'include',
						value: '={{ $value.join(",") }}',
					},
				},
			},
			{
				displayName: 'Schools Phase',
				name: 'phase',
				type: 'options',
				options: [
					{ name: 'All', value: 'all' },
					{ name: 'Primary', value: 'primary' },
					{ name: 'Secondary', value: 'secondary' },
				],
				default: 'all',
				routing: { send: { type: 'query', property: 'phase' } },
			},
			{
				displayName: 'Schools to Return',
				name: 'schools',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 10 },
				default: 5,
				routing: { send: { type: 'query', property: 'schools' } },
			},
		],
	},
];

export class Vardic implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Vardic',
		name: 'vardic',
		icon: { light: 'file:../../icons/vardic.svg', dark: 'file:../../icons/vardic.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description: 'UK vehicle, company, sanctions, postcode and EORI checks',
		defaults: { name: 'Vardic' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'vardicApi', required: true }],
		requestDefaults: {
			baseURL: 'https://api.vardic.dev',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
		},
		properties: [resourceProp, ...operations, ...fields],
	};
}
