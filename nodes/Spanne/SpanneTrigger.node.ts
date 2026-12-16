import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import {
	headerValue,
	MAX_SEEN_DELIVERIES,
	spanneApiRequest,
	verifySpanneSignature,
} from './helpers.js';

interface TriggerStaticData extends IDataObject {
	webhookSecret?: string;
	webhookUrl?: string;
	seenDeliveries?: string[];
}

export class SpanneTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Spanne Trigger',
		name: 'spanneTrigger',
		icon: { light: 'file:spanne.svg', dark: 'file:spanne.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Triggers a workflow on signed Spanne monitor and catalogue run webhooks',
		defaults: {
			name: 'Spanne Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'spanneApi',
				required: true,
			},
		],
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
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['monitor.alert'],
				description: 'Spanne webhook events that should trigger this workflow',
				options: [
					{
						name: 'Credits Low',
						value: 'credits.low',
						description: 'Triggered when the account balance drops below a threshold',
					},
					{
						name: 'Monitor Alert',
						value: 'monitor.alert',
						description: 'Triggered when a monitored product hits an alert rule',
					},
					{
						name: 'Monitor Check',
						value: 'monitor.check',
						description: 'Triggered after a monitor cycle finishes with changed products',
					},
					{
						name: 'Monitor Paused',
						value: 'monitor.paused',
						description: 'Triggered when a monitor pauses (for example, low balance or hold)',
					},
					{
						name: 'Monitor Resumed',
						value: 'monitor.resumed',
						description: 'Triggered when a paused monitor resumes',
					},
					{
						name: 'Run Cancelled',
						value: 'run.cancelled',
						description: 'Triggered when a catalogue run is cancelled',
					},
					{
						name: 'Run Failed',
						value: 'run.failed',
						description: 'Triggered when a catalogue run fails',
					},
					{
						name: 'Run Succeeded',
						value: 'run.succeeded',
						description: 'Triggered when a catalogue run finishes with CSV/XLSX links',
					},
					{
						name: 'Webhook Test',
						value: 'webhook.test',
						description: 'Triggered by a manual webhook test event',
					},
				],
			},
			{
				displayName: 'Alert Filter',
				name: 'alertTypes',
				type: 'multiOptions',
				default: [],
				description:
					'For monitor.alert events, only emit when at least one selected alert fired (leave empty for all alerts)',
				options: [
					{
						name: 'First Place Lost',
						value: 'first_place_lost',
					},
					{
						name: 'Gap Crosses Threshold',
						value: 'gap_crosses',
					},
					{
						name: 'New Cheaper Competitor',
						value: 'new_cheaper_competitor',
					},
					{
						name: 'Rank Drop',
						value: 'rank_drop',
					},
				],
			},
			{
				displayName: 'Split Alert Products',
				name: 'splitAlertProducts',
				type: 'boolean',
				default: false,
				description:
					'Whether to output one workflow item per matching product on monitor.alert events instead of one item per event',
			},
			{
				displayName: 'Replace Existing Webhook',
				name: 'replaceExisting',
				type: 'boolean',
				default: false,
				description:
					'Whether to overwrite an existing Spanne account webhook if a different URL is already registered (Spanne holds one webhook URL per account)',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				if (!webhookUrl) {
					throw new NodeOperationError(this.getNode(), 'Could not determine n8n webhook URL.');
				}

				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
				const current = await spanneApiRequest(this, 'GET', '/v1/webhook');
				const webhook = current.webhook as IDataObject | null | undefined;
				const existingUrl = typeof webhook?.url === 'string' ? webhook.url : null;

				if (existingUrl === webhookUrl && typeof staticData.webhookSecret === 'string' && staticData.webhookSecret.length > 0) {
					return true;
				}

				const replaceExisting = this.getNodeParameter('replaceExisting', false) as boolean;
				if (existingUrl && existingUrl !== webhookUrl && !replaceExisting) {
					throw new NodeOperationError(
						this.getNode(),
						`Your Spanne account already sends webhooks to ${existingUrl}. Enable "Replace Existing Webhook" only if you want this workflow to replace that URL.`,
					);
				}

				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				if (!webhookUrl) {
					throw new NodeOperationError(this.getNode(), 'Could not determine n8n webhook URL.');
				}

				const created = await spanneApiRequest(this, 'PUT', '/v1/webhook', { url: webhookUrl });
				const webhook = created.webhook as IDataObject | undefined;
				const secret = typeof webhook?.secret === 'string' ? webhook.secret : '';
				if (!secret) {
					throw new NodeOperationError(
						this.getNode(),
						'Spanne did not return a webhook signing secret.',
					);
				}

				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;
				staticData.webhookSecret = secret;
				staticData.webhookUrl = webhookUrl;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;

				const current = await spanneApiRequest(this, 'GET', '/v1/webhook');
				const webhook = current.webhook as IDataObject | null | undefined;
				const existingUrl = typeof webhook?.url === 'string' ? webhook.url : null;

				if (existingUrl && existingUrl === webhookUrl) {
					await spanneApiRequest(this, 'DELETE', '/v1/webhook');
				}

				delete staticData.webhookSecret;
				delete staticData.webhookUrl;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject() as { rawBody?: Buffer | string };
		const res = this.getResponseObject();
		const headers = this.getHeaderData() as IDataObject;
		const bodyData = this.getBodyData();
		const staticData = this.getWorkflowStaticData('node') as TriggerStaticData;

		const secret = staticData.webhookSecret;
		if (!secret) {
			res.status(401).json({ error: 'webhook_not_configured' });
			return { noWebhookResponse: true };
		}

		const rawBody =
			req.rawBody !== undefined
				? req.rawBody
				: typeof bodyData === 'string'
					? bodyData
					: JSON.stringify(bodyData ?? {});

		const signature = headerValue(headers, 'spanne-signature');
		if (!verifySpanneSignature(rawBody, signature, secret)) {
			res.status(401).json({ error: 'invalid_signature' });
			return { noWebhookResponse: true };
		}

		let parsed: IDataObject;
		try {
			const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
			parsed = JSON.parse(text) as IDataObject;
		} catch {
			res.status(400).json({ error: 'invalid_json' });
			return { noWebhookResponse: true };
		}

		const deliveryId =
			headerValue(headers, 'spanne-delivery') ??
			(typeof parsed.id === 'string' ? parsed.id : undefined);

		if (deliveryId) {
			const seen = Array.isArray(staticData.seenDeliveries) ? staticData.seenDeliveries : [];
			if (seen.includes(deliveryId)) {
				res.status(200).json({ ok: true, duplicate: true });
				return { noWebhookResponse: true };
			}
			seen.push(deliveryId);
			staticData.seenDeliveries =
				seen.length > MAX_SEEN_DELIVERIES ? seen.slice(-MAX_SEEN_DELIVERIES) : seen;
		}

		const eventType =
			headerValue(headers, 'spanne-event') ??
			(typeof parsed.type === 'string' ? parsed.type : '');
		const wantedEvents = this.getNodeParameter('events', []) as string[];
		if (!wantedEvents.includes(eventType)) {
			res.status(200).json({ ok: true, filtered: true });
			return { noWebhookResponse: true };
		}

		const wantedAlerts = this.getNodeParameter('alertTypes', []) as string[];
		const splitAlertProducts = this.getNodeParameter('splitAlertProducts', false) as boolean;

		if (eventType === 'monitor.alert') {
			const data = (parsed.data ?? {}) as IDataObject;
			const allProducts = Array.isArray(data.products) ? (data.products as IDataObject[]) : [];
			const matchingProducts =
				wantedAlerts.length > 0
					? allProducts.filter((p) => {
							const alerts = Array.isArray(p.alerts) ? (p.alerts as string[]) : [];
							return alerts.some((a) => wantedAlerts.includes(a));
						})
					: allProducts;

			if (wantedAlerts.length > 0 && matchingProducts.length === 0) {
				res.status(200).json({ ok: true, filtered: true });
				return { noWebhookResponse: true };
			}

			if (splitAlertProducts) {
				const items = matchingProducts.map((product) => ({
					deliveryId: deliveryId ?? null,
					event: eventType,
					monitorId: data.monitorId ?? null,
					checkedAt: data.checkedAt ?? null,
					...product,
				}));
				return {
					workflowData: [this.helpers.returnJsonArray(items)],
				};
			}

			const payload: IDataObject = {
				deliveryId: deliveryId ?? null,
				event: eventType,
				...parsed,
				data: {
					...data,
					products: matchingProducts,
				},
			};
			return {
				workflowData: [this.helpers.returnJsonArray([payload])],
			};
		}

		const payload: IDataObject = {
			deliveryId: deliveryId ?? null,
			event: eventType,
			...parsed,
		};
		return {
			workflowData: [this.helpers.returnJsonArray([payload])],
		};
	}
}
