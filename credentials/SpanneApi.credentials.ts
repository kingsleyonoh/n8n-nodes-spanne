import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SpanneApi implements ICredentialType {
	name = 'spanneApi';

	displayName = 'Spanne API';

	icon: Icon = {
		light: 'file:../nodes/Spanne/spanne.svg',
		dark: 'file:../nodes/Spanne/spanne.dark.svg',
	};

	documentationUrl = 'https://spanne.dev/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'sk_spanne_...',
			description: 'Your Spanne API key from the Spanne CLI, MCP sign-up, or account dashboard',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.spanne.dev',
			required: true,
			description: 'Base URL of the Spanne API (leave the default for production)',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/me',
			method: 'GET',
		},
	};
}
