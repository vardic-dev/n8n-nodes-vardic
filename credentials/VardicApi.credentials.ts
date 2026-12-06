import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class VardicApi implements ICredentialType {
	name = 'vardicApi';

	displayName = 'Vardic API';

	icon: Icon = { light: 'file:../icons/vardic.svg', dark: 'file:../icons/vardic.dark.svg' };

	documentationUrl = 'https://vardic.dev/docs/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Your Vardic key. Use a vd_live_ key for real data and watches, or a vd_test_ key for sandbox data. Free keys are at vardic.dev/signup.',
		},
		{
			displayName: 'Webhook Secret',
			name: 'webhookSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Optional. Used by the Vardic Trigger to check webhook signatures. Leave empty and the trigger reads it from your account with the API key.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.vardic.dev',
			url: '/v1/account',
			method: 'GET',
		},
	};
}
