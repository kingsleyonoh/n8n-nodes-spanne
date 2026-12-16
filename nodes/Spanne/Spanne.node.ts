import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { parseList, spanneApiRequest } from './helpers.js';

function buildQueryOptions(fields: IDataObject, includeRaw: boolean): IDataObject | undefined {
	const options: IDataObject = {};
	if (typeof fields.depth === 'string' && fields.depth.trim() !== '') {
		const d = fields.depth.trim().toLowerCase();
		options.depth = d === 'all' ? 'all' : Number(d);
	}
	if (includeRaw && typeof fields.raw === 'boolean') {
		options.raw = fields.raw;
	}
	if (typeof fields.ownRank === 'boolean') {
		options.ownRank = fields.ownRank;
	}
	const sellers = parseList(fields.sellers as string | undefined);
	if (sellers.length > 0) {
		options.sellers = sellers;
	}
	const ignoreShops = parseList(fields.ignoreShops as string | undefined);
	if (ignoreShops.length > 0) {
		options.ignoreShops = ignoreShops;
	}
	return Object.keys(options).length > 0 ? options : undefined;
}

function buildAlerts(fields: IDataObject): IDataObject | undefined {
	const alerts: IDataObject = {};
	if (fields.firstPlaceLost === true) alerts.firstPlaceLost = true;
	if (fields.newCheaperCompetitor === true) alerts.newCheaperCompetitor = true;
	if (typeof fields.rankDrop === 'number' && fields.rankDrop > 0) {
		alerts.rankDrop = fields.rankDrop;
	}
	if (typeof fields.gapCrossesCents === 'number' && fields.gapCrossesCents > 0) {
		alerts.gapCrossesCents = fields.gapCrossesCents;
	}
	return Object.keys(alerts).length > 0 ? alerts : undefined;
}

export class Spanne implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Spanne',
		name: 'spanne',
		icon: { light: 'file:spanne.svg', dark: 'file:spanne.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description: 'Read idealo competitor prices, ranks, gaps, monitors, and catalogue runs',
		defaults: {
			name: 'Spanne',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'spanneApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				default: 'product',
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Catalogue Run', value: 'run' },
					{ name: 'Monitor', value: 'monitor' },
					{ name: 'Product', value: 'product' },
					{ name: 'Store', value: 'store' },
				],
			},

			// ------------------------------------------------------------------
			// Operations
			// ------------------------------------------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				default: 'get',
				options: [
					{
						name: 'Get',
						value: 'get',
						description: 'Get account balance, business declaration, and invoice details',
						action: 'Get account details',
					},
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['store'] } },
				default: 'getAll',
				options: [
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'Get many connected idealo shops and catalogue estimates',
						action: 'Get many connected shops',
					},
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['product'] } },
				default: 'getOffers',
				options: [
					{
						name: 'Get Offers',
						value: 'getOffers',
						description: 'Look up competitor offers, rank, and gaps for one idealo product (uses 1 result)',
						action: 'Get offers for a product',
					},
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['monitor'] } },
				default: 'getAll',
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Create a scheduled monitor for chosen products (uses 1 result per product checked)',
						action: 'Create a monitor',
					},
					{
						name: 'Get',
						value: 'get',
						description: 'Get one monitor and its recent cycles',
						action: 'Get a monitor',
					},
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'Get many monitors on the account',
						action: 'Get many monitors',
					},
					{
						name: 'Get Results',
						value: 'getResults',
						description: 'Read each monitored product’s latest competitor result and changes',
						action: 'Get monitor results',
					},
					{
						name: 'Pause',
						value: 'pause',
						description: 'Pause a monitor so nothing is checked or charged',
						action: 'Pause a monitor',
					},
					{
						name: 'Resume',
						value: 'resume',
						description: 'Resume a paused monitor',
						action: 'Resume a monitor',
					},
					{
						name: 'Stop',
						value: 'stop',
						description: 'Stop a monitor permanently',
						action: 'Stop a monitor',
					},
					{
						name: 'Update',
						value: 'update',
						description: 'Update a monitor’s products, interval, alert rules, or options',
						action: 'Update a monitor',
					},
				],
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['run'] } },
				default: 'start',
				options: [
					{
						name: 'Cancel',
						value: 'cancel',
						description: 'Cancel a queued or running catalogue run',
						action: 'Cancel a catalogue run',
					},
					{
						name: 'Get',
						value: 'get',
						description: 'Get a catalogue run’s status, summary, and download links',
						action: 'Get a catalogue run',
					},
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'Get many previous catalogue runs, newest first',
						action: 'Get many catalogue runs',
					},
					{
						name: 'Get Results',
						value: 'getResults',
						description: 'Read a finished catalogue run’s priced rows, matched by SKU and EAN',
						action: 'Get catalogue run results',
					},
					{
						name: 'Start',
						value: 'start',
						description: 'Start a catalogue run for a connected shop (uses 1 result per product priced)',
						action: 'Start a catalogue run',
					},
				],
			},

			// ------------------------------------------------------------------
			// Product: Get Offers
			// ------------------------------------------------------------------
			{
				displayName: 'Product ID or URL',
				name: 'product',
				type: 'string',
				required: true,
				default: '',
				placeholder: '5505557 or https://www.idealo.de/preisvergleich/OffersOfProduct/5505557.html',
				description: 'Idealo product ID or full idealo product URL from any of the six sites',
				displayOptions: { show: { resource: ['product'], operation: ['getOffers'] } },
			},
			{
				displayName: 'Country',
				name: 'country',
				type: 'options',
				default: 'de',
				description: 'Idealo site to read. A full product URL sets it by itself; this must match it.',
				options: [
					{ name: 'Austria (idealo.at)', value: 'at' },
					{ name: 'France (idealo.fr)', value: 'fr' },
					{ name: 'Germany (idealo.de)', value: 'de' },
					{ name: 'Italy (idealo.it)', value: 'it' },
					{ name: 'Spain (idealo.es)', value: 'es' },
					{ name: 'United Kingdom (idealo.co.uk, GBP)', value: 'uk' },
				],
				displayOptions: { show: { resource: ['product'], operation: ['getOffers'] } },
			},
			{
				displayName: 'Options',
				name: 'productOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['product'], operation: ['getOffers'] } },
				options: [
					{
						displayName: 'Depth',
						name: 'depth',
						type: 'string',
						default: '2',
						description: 'Number of cheapest competitors to return, or "all" for every shop',
					},
					{
						displayName: 'Ignore Shops',
						name: 'ignoreShops',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to exclude from competitor calculations',
					},
					{
						displayName: 'Max Age (Seconds)',
						name: 'maxAgeSeconds',
						type: 'number',
						default: 1800,
						typeOptions: { minValue: 60 },
						description: 'Maximum cached offer age in seconds (minimum 60)',
					},
					{
						displayName: 'Own Rank',
						name: 'ownRank',
						type: 'boolean',
						default: true,
						description: 'Whether to compute your shop’s rank and gaps when Own Shop ID is provided',
					},
					{
						displayName: 'Own Shop ID',
						name: 'ownShopId',
						type: 'string',
						default: '',
						description: 'Your idealo shop ID so Spanne returns your rank, gaps, and headroom',
					},
					{
						displayName: 'Raw Offers',
						name: 'raw',
						type: 'boolean',
						default: false,
						description: 'Whether to include every raw offer as listed on idealo',
					},
					{
						displayName: 'Sellers',
						name: 'sellers',
						type: 'string',
						default: '',
						description: 'Comma-separated competitor shop names or IDs to report explicitly',
					},
				],
			},

			// ------------------------------------------------------------------
			// Monitor: Shared ID
			// ------------------------------------------------------------------
			{
				displayName: 'Monitor ID',
				name: 'monitorId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'mon_...',
				description: 'ID of the monitor',
				displayOptions: {
					show: {
						resource: ['monitor'],
						operation: ['get', 'getResults', 'pause', 'resume', 'stop', 'update'],
					},
				},
			},

			// Monitor: Create
			{
				displayName: 'Store ID',
				name: 'storeId',
				type: 'string',
				default: '',
				placeholder: 'store_...',
				description: 'Connected store ID (required when selecting all products, SKUs, or EANs; optional for product IDs)',
				displayOptions: { show: { resource: ['monitor'], operation: ['create'] } },
			},
			{
				displayName: 'Country',
				name: 'monitorCountry',
				type: 'options',
				default: 'de',
				description: 'Idealo site for a monitor without a store (product IDs). A connected store uses its own site.',
				options: [
					{ name: 'Austria (idealo.at)', value: 'at' },
					{ name: 'France (idealo.fr)', value: 'fr' },
					{ name: 'Germany (idealo.de)', value: 'de' },
					{ name: 'Italy (idealo.it)', value: 'it' },
					{ name: 'Spain (idealo.es)', value: 'es' },
					{ name: 'United Kingdom (idealo.co.uk, GBP)', value: 'uk' },
				],
				displayOptions: { show: { resource: ['monitor'], operation: ['create'] } },
			},
			{
				displayName: 'Selection Type',
				name: 'selectionType',
				type: 'options',
				default: 'all',
				description: 'Which products the monitor should check',
				displayOptions: { show: { resource: ['monitor'], operation: ['create'] } },
				options: [
					{ name: 'All Store Products', value: 'all' },
					{ name: 'EANs', value: 'eans' },
					{ name: 'Idealo Product IDs', value: 'productIds' },
					{ name: 'SKUs', value: 'skus' },
				],
			},
			{
				displayName: 'Selection Values',
				name: 'selectionValues',
				type: 'string',
				required: true,
				default: '',
				description: 'Comma- or newline-separated product IDs, SKUs, or EANs to watch',
				displayOptions: {
					show: {
						resource: ['monitor'],
						operation: ['create'],
						selectionType: ['productIds', 'skus', 'eans'],
					},
				},
			},
			{
				displayName: 'Interval (Hours)',
				name: 'intervalHours',
				type: 'options',
				default: 6,
				description: 'How often Spanne checks each product in the monitor',
				displayOptions: { show: { resource: ['monitor'], operation: ['create'] } },
				options: [
					{ name: 'Every 3 Hours', value: 3 },
					{ name: 'Every 4 Hours', value: 4 },
					{ name: 'Every 6 Hours', value: 6 },
					{ name: 'Every 12 Hours', value: 12 },
					{ name: 'Every 24 Hours', value: 24 },
				],
			},
			{
				displayName: 'Additional Fields',
				name: 'monitorCreateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['monitor'], operation: ['create'] } },
				options: [
					{
						displayName: 'Alert: First Place Lost',
						name: 'firstPlaceLost',
						type: 'boolean',
						default: false,
						description: 'Whether to alert when your shop loses cheapest-with-shipping rank',
					},
					{
						displayName: 'Alert: Gap Crosses (Cents)',
						name: 'gapCrossesCents',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0 },
						description: 'Alert when your gap to cheapest exceeds this amount in euro cents (0 disables)',
					},
					{
						displayName: 'Alert: New Cheaper Competitor',
						name: 'newCheaperCompetitor',
						type: 'boolean',
						default: false,
						description: 'Whether to alert when a new shop undercuts your delivered total',
					},
					{
						displayName: 'Alert: Rank Drop',
						name: 'rankDrop',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0 },
						description: 'Alert when your rank drops by at least this many places (0 disables)',
					},
					{
						displayName: 'Catalogue Refresh',
						name: 'catalogueRefresh',
						type: 'options',
						default: 'manual',
						options: [
							{ name: 'Daily', value: 'daily' },
							{ name: 'Manual', value: 'manual' },
						],
						description: 'Whether to pull the store catalogue daily (only with All Store Products)',
					},
					{
						displayName: 'Depth',
						name: 'depth',
						type: 'string',
						default: '2',
						description: 'Number of cheapest competitors to store, or "all"',
					},
					{
						displayName: 'Ignore Shops',
						name: 'ignoreShops',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to exclude',
					},
					{
						displayName: 'Name',
						name: 'name',
						type: 'string',
						default: '',
						description: 'Human-readable label for the monitor',
					},
					{
						displayName: 'Own Rank',
						name: 'ownRank',
						type: 'boolean',
						default: true,
						description: 'Whether to compute your shop’s rank and gaps',
					},
					{
						displayName: 'Own Shop ID',
						name: 'ownShopId',
						type: 'string',
						default: '',
						description: 'Idealo shop ID when watching product IDs without a connected store',
					},
					{
						displayName: 'Sellers',
						name: 'sellers',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to report explicitly',
					},
				],
			},

			// Monitor: Update
			{
				displayName: 'Update Fields',
				name: 'monitorUpdateFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['monitor'], operation: ['update'] } },
				options: [
					{
						displayName: 'Add EANs',
						name: 'addEans',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated EANs to add to the monitor',
					},
					{
						displayName: 'Add Product IDs',
						name: 'addProductIds',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated idealo product IDs to add',
					},
					{
						displayName: 'Add SKUs',
						name: 'addSkus',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated SKUs to add to the monitor',
					},
					{
						displayName: 'Alert: First Place Lost',
						name: 'firstPlaceLost',
						type: 'boolean',
						default: false,
						description: 'Whether to alert when your shop loses first place',
					},
					{
						displayName: 'Alert: Gap Crosses (Cents)',
						name: 'gapCrossesCents',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0 },
						description: 'Alert when your gap exceeds this amount in euro cents',
					},
					{
						displayName: 'Alert: New Cheaper Competitor',
						name: 'newCheaperCompetitor',
						type: 'boolean',
						default: false,
						description: 'Whether to alert when a new shop undercuts you',
					},
					{
						displayName: 'Alert: Rank Drop',
						name: 'rankDrop',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0 },
						description: 'Alert when your rank drops by at least this many places',
					},
					{
						displayName: 'Catalogue Refresh',
						name: 'catalogueRefresh',
						type: 'options',
						default: 'manual',
						options: [
							{ name: 'Daily', value: 'daily' },
							{ name: 'Manual', value: 'manual' },
						],
					},
					{
						displayName: 'Depth',
						name: 'depth',
						type: 'string',
						default: '2',
						description: 'Number of cheapest competitors to store, or "all"',
					},
					{
						displayName: 'Ignore Shops',
						name: 'ignoreShops',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to exclude',
					},
					{
						displayName: 'Interval (Hours)',
						name: 'intervalHours',
						type: 'options',
						default: 6,
						options: [
							{ name: 'Every 3 Hours', value: 3 },
							{ name: 'Every 4 Hours', value: 4 },
							{ name: 'Every 6 Hours', value: 6 },
							{ name: 'Every 12 Hours', value: 12 },
							{ name: 'Every 24 Hours', value: 24 },
						],
					},
					{
						displayName: 'Name',
						name: 'name',
						type: 'string',
						default: '',
						description: 'Updated label for the monitor',
					},
					{
						displayName: 'Own Rank',
						name: 'ownRank',
						type: 'boolean',
						default: true,
						description: 'Whether to compute your shop’s rank and gaps',
					},
					{
						displayName: 'Remove EANs',
						name: 'removeEans',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated EANs to remove',
					},
					{
						displayName: 'Remove Product IDs',
						name: 'removeProductIds',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated idealo product IDs to remove',
					},
					{
						displayName: 'Remove SKUs',
						name: 'removeSkus',
						type: 'string',
						default: '',
						description: 'Comma- or newline-separated SKUs to remove',
					},
					{
						displayName: 'Sellers',
						name: 'sellers',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to report explicitly',
					},
				],
			},

			// Monitor: Get Results
			{
				displayName: 'Filters',
				name: 'monitorResultFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['monitor'], operation: ['getResults'] } },
				options: [
					{
						displayName: 'Changed Only',
						name: 'changedOnly',
						type: 'boolean',
						default: false,
						description: 'Whether to return only products that changed on their latest check',
					},
					{
						displayName: 'Cursor',
						name: 'cursor',
						type: 'string',
						default: '',
						description: 'Pagination cursor from the previous response',
					},
					{
						displayName: 'Limit',
						name: 'limit',
						type: 'number',
						default: 50,
						typeOptions: { minValue: 1, maxValue: 500 },
						description: 'Max number of results to return',
					},
					{
						displayName: 'Since',
						name: 'since',
						type: 'string',
						default: '',
						placeholder: '2026-12-09T00:00:00Z',
						description: 'Only include rows updated since this ISO-8601 timestamp',
					},
				],
			},

			// ------------------------------------------------------------------
			// Catalogue Run: Start
			// ------------------------------------------------------------------
			{
				displayName: 'Store ID',
				name: 'runStoreId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'store_...',
				description: 'Connected store ID to price',
				displayOptions: { show: { resource: ['run'], operation: ['start'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'runStartFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['run'], operation: ['start'] } },
				options: [
					{
						displayName: 'Depth',
						name: 'depth',
						type: 'string',
						default: '2',
						description: 'Number of cheapest competitors to return, or "all"',
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						description: 'Optional Idempotency-Key header so retries return the same run',
					},
					{
						displayName: 'Ignore Shops',
						name: 'ignoreShops',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to exclude',
					},
					{
						displayName: 'Max Age (Seconds)',
						name: 'maxAgeSeconds',
						type: 'number',
						default: 1800,
						typeOptions: { minValue: 60 },
						description: 'Maximum cached offer age in seconds (minimum 60)',
					},
					{
						displayName: 'Own Rank',
						name: 'ownRank',
						type: 'boolean',
						default: true,
						description: 'Whether to compute your shop’s rank and gaps',
					},
					{
						displayName: 'Product IDs',
						name: 'productIds',
						type: 'string',
						default: '',
						description: 'Optional comma- or newline-separated idealo product IDs to price (omit for full catalogue)',
					},
					{
						displayName: 'Raw Offers',
						name: 'raw',
						type: 'boolean',
						default: false,
						description: 'Whether to include raw idealo offers in results',
					},
					{
						displayName: 'Refresh Catalogue',
						name: 'refreshCatalogue',
						type: 'boolean',
						default: false,
						description: 'Whether to pull a fresh idealo Business API offer report before pricing',
					},
					{
						displayName: 'Sellers',
						name: 'sellers',
						type: 'string',
						default: '',
						description: 'Comma-separated shop names or IDs to report explicitly',
					},
				],
			},

			// Catalogue Run: Shared ID
			{
				displayName: 'Run ID',
				name: 'runId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'run_...',
				description: 'ID of the catalogue run',
				displayOptions: {
					show: {
						resource: ['run'],
						operation: ['cancel', 'get', 'getResults'],
					},
				},
			},

			// Catalogue Run: Get Many Filters
			{
				displayName: 'Filters',
				name: 'runListFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['run'], operation: ['getAll'] } },
				options: [
					{
						displayName: 'Cursor',
						name: 'cursor',
						type: 'string',
						default: '',
						description: 'Pagination cursor from the previous response',
					},
					{
						displayName: 'Limit',
						name: 'limit',
						type: 'number',
						default: 50,
						typeOptions: { minValue: 1, maxValue: 100 },
						description: 'Max number of results to return',
					},
					{
						displayName: 'Store ID',
						name: 'storeId',
						type: 'string',
						default: '',
						description: 'Filter runs by connected store ID',
					},
				],
			},

			// Catalogue Run: Get Results Filters
			{
				displayName: 'Filters',
				name: 'runResultFilters',
				type: 'collection',
				placeholder: 'Add Filter',
				default: {},
				displayOptions: { show: { resource: ['run'], operation: ['getResults'] } },
				options: [
					{
						displayName: 'Changed Only',
						name: 'changedOnly',
						type: 'boolean',
						default: false,
						description: 'Whether to return only products whose rank or cheapest competitor changed since the previous run',
					},
					{
						displayName: 'Limit',
						name: 'limit',
						type: 'number',
						default: 50,
						typeOptions: { minValue: 1, maxValue: 1000 },
						description: 'Max number of results to return',
					},
					{
						displayName: 'Min Gap (Cents)',
						name: 'minGapCents',
						type: 'number',
						default: 0,
						description: 'Only include rows where your delivered total exceeds the cheapest competitor by at least this many cents',
					},
					{
						displayName: 'Offset',
						name: 'offset',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0 },
						description: 'Number of rows to skip for pagination',
					},
					{
						displayName: 'Only Not Cheapest',
						name: 'onlyNotCheapest',
						type: 'boolean',
						default: false,
						description: 'Whether to return only products where your shop is not rank 1',
					},
					{
						displayName: 'Sort',
						name: 'sort',
						type: 'options',
						default: 'gap',
						options: [
							{ name: 'Catalogue Order', value: 'catalogue' },
							{ name: 'Largest Gap First', value: 'gap' },
						],
					},
					{
						displayName: 'Status',
						name: 'status',
						type: 'string',
						default: '',
						placeholder: 'own_offer_missing',
						description: 'Filter by row status (e.g. ok, own_offer_missing, no_offers)',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let response: IDataObject;

				if (resource === 'account' && operation === 'get') {
					response = await spanneApiRequest(this, 'GET', '/v1/me');
				} else if (resource === 'store' && operation === 'getAll') {
					response = await spanneApiRequest(this, 'GET', '/v1/stores');
				} else if (resource === 'product' && operation === 'getOffers') {
					const rawProduct = (this.getNodeParameter('product', i) as string).trim();
					const opts = this.getNodeParameter('productOptions', i, {}) as IDataObject;
					const qs: IDataObject = {};
					const country = this.getNodeParameter('country', i, 'de') as string;
					if (country) qs.country = country;
					if (typeof opts.depth === 'string' && opts.depth.trim() !== '') {
						qs.depth = opts.depth.trim();
					}
					if (typeof opts.raw === 'boolean') qs.raw = String(opts.raw);
					if (typeof opts.ownRank === 'boolean') qs.ownRank = String(opts.ownRank);
					if (typeof opts.ownShopId === 'string' && opts.ownShopId.trim() !== '') {
						qs.ownShopId = opts.ownShopId.trim();
					}
					if (typeof opts.sellers === 'string' && opts.sellers.trim() !== '') {
						qs.sellers = parseList(opts.sellers).join(',');
					}
					if (typeof opts.ignoreShops === 'string' && opts.ignoreShops.trim() !== '') {
						qs.ignoreShops = parseList(opts.ignoreShops).join(',');
					}
					if (typeof opts.maxAgeSeconds === 'number' && opts.maxAgeSeconds >= 60) {
						qs.maxAgeSeconds = String(opts.maxAgeSeconds);
					}
					if (/^https?:\/\//i.test(rawProduct)) {
						qs.url = rawProduct;
						response = await spanneApiRequest(this, 'GET', '/v1/offers', undefined, qs);
					} else {
						response = await spanneApiRequest(
							this,
							'GET',
							`/v1/products/${encodeURIComponent(rawProduct)}/offers`,
							undefined,
							qs,
						);
					}
				} else if (resource === 'monitor') {
					if (operation === 'create') {
						const storeId = (this.getNodeParameter('storeId', i, '') as string).trim();
						const selectionType = this.getNodeParameter('selectionType', i) as string;
						const intervalHours = this.getNodeParameter('intervalHours', i) as number;
						const fields = this.getNodeParameter('monitorCreateFields', i, {}) as IDataObject;

						const selection: IDataObject =
							selectionType === 'all'
								? { all: true }
								: {
										[selectionType]: parseList(
											this.getNodeParameter('selectionValues', i, '') as string,
										),
									};

						const body: IDataObject = { selection, intervalHours };
						if (storeId) body.storeId = storeId;
						else body.country = this.getNodeParameter('monitorCountry', i, 'de') as string;
						if (typeof fields.name === 'string' && fields.name.trim() !== '') {
							body.name = fields.name.trim();
						}
						if (typeof fields.ownShopId === 'string' && fields.ownShopId.trim() !== '') {
							body.ownShopId = fields.ownShopId.trim();
						}
						if (typeof fields.catalogueRefresh === 'string') {
							body.catalogueRefresh = fields.catalogueRefresh;
						}
						const options = buildQueryOptions(fields, false);
						if (options) body.options = options;
						const alerts = buildAlerts(fields);
						if (alerts) body.alerts = alerts;

						response = await spanneApiRequest(this, 'POST', '/v1/monitors', body);
					} else if (operation === 'getAll') {
						response = await spanneApiRequest(this, 'GET', '/v1/monitors');
					} else if (operation === 'get') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'GET', `/v1/monitors/${monitorId}`);
					} else if (operation === 'pause') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'POST', `/v1/monitors/${monitorId}/pause`);
					} else if (operation === 'resume') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'POST', `/v1/monitors/${monitorId}/resume`);
					} else if (operation === 'stop') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'DELETE', `/v1/monitors/${monitorId}`);
					} else if (operation === 'getResults') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						const filters = this.getNodeParameter('monitorResultFilters', i, {}) as IDataObject;
						const qs: IDataObject = {};
						if (filters.changedOnly === true) qs.changedOnly = 'true';
						if (typeof filters.since === 'string' && filters.since.trim() !== '') {
							qs.since = filters.since.trim();
						}
						if (typeof filters.cursor === 'string' && filters.cursor.trim() !== '') {
							qs.cursor = filters.cursor.trim();
						}
						if (typeof filters.limit === 'number' && filters.limit > 0) {
							qs.limit = String(filters.limit);
						}
						response = await spanneApiRequest(
							this,
							'GET',
							`/v1/monitors/${monitorId}/results`,
							undefined,
							qs,
						);
					} else if (operation === 'update') {
						const monitorId = encodeURIComponent(
							(this.getNodeParameter('monitorId', i) as string).trim(),
						);
						const fields = this.getNodeParameter('monitorUpdateFields', i, {}) as IDataObject;
						const body: IDataObject = {};
						if (typeof fields.name === 'string' && fields.name.trim() !== '') {
							body.name = fields.name.trim();
						}
						if (typeof fields.intervalHours === 'number') {
							body.intervalHours = fields.intervalHours;
						}
						if (typeof fields.catalogueRefresh === 'string') {
							body.catalogueRefresh = fields.catalogueRefresh;
						}
						const options = buildQueryOptions(fields, false);
						if (options) body.options = options;
						const alerts = buildAlerts(fields);
						if (alerts) body.alerts = alerts;

						const add: IDataObject = {};
						const addP = parseList(fields.addProductIds as string | undefined);
						const addS = parseList(fields.addSkus as string | undefined);
						const addE = parseList(fields.addEans as string | undefined);
						if (addP.length) add.productIds = addP;
						if (addS.length) add.skus = addS;
						if (addE.length) add.eans = addE;
						if (Object.keys(add).length) body.add = add;

						const remove: IDataObject = {};
						const remP = parseList(fields.removeProductIds as string | undefined);
						const remS = parseList(fields.removeSkus as string | undefined);
						const remE = parseList(fields.removeEans as string | undefined);
						if (remP.length) remove.productIds = remP;
						if (remS.length) remove.skus = remS;
						if (remE.length) remove.eans = remE;
						if (Object.keys(remove).length) body.remove = remove;

						response = await spanneApiRequest(this, 'PATCH', `/v1/monitors/${monitorId}`, body);
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported monitor operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else if (resource === 'run') {
					if (operation === 'start') {
						const storeId = (this.getNodeParameter('runStoreId', i) as string).trim();
						const fields = this.getNodeParameter('runStartFields', i, {}) as IDataObject;
						const body: IDataObject = { storeId };
						const productIds = parseList(fields.productIds as string | undefined);
						if (productIds.length) body.productIds = productIds;
						if (fields.refreshCatalogue === true) body.refreshCatalogue = true;
						if (typeof fields.maxAgeSeconds === 'number' && fields.maxAgeSeconds >= 60) {
							body.maxAgeSeconds = fields.maxAgeSeconds;
						}
						const options = buildQueryOptions(fields, true);
						if (options) body.options = options;
						const headers: IDataObject = {};
						if (typeof fields.idempotencyKey === 'string' && fields.idempotencyKey.trim() !== '') {
							headers['Idempotency-Key'] = fields.idempotencyKey.trim();
						}
						response = await spanneApiRequest(this, 'POST', '/v1/runs', body, undefined, headers);
					} else if (operation === 'getAll') {
						const filters = this.getNodeParameter('runListFilters', i, {}) as IDataObject;
						const qs: IDataObject = {};
						if (typeof filters.storeId === 'string' && filters.storeId.trim() !== '') {
							qs.storeId = filters.storeId.trim();
						}
						if (typeof filters.cursor === 'string' && filters.cursor.trim() !== '') {
							qs.cursor = filters.cursor.trim();
						}
						if (typeof filters.limit === 'number' && filters.limit > 0) {
							qs.limit = String(filters.limit);
						}
						response = await spanneApiRequest(this, 'GET', '/v1/runs', undefined, qs);
					} else if (operation === 'get') {
						const runId = encodeURIComponent(
							(this.getNodeParameter('runId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'GET', `/v1/runs/${runId}`);
					} else if (operation === 'cancel') {
						const runId = encodeURIComponent(
							(this.getNodeParameter('runId', i) as string).trim(),
						);
						response = await spanneApiRequest(this, 'POST', `/v1/runs/${runId}/cancel`);
					} else if (operation === 'getResults') {
						const runId = encodeURIComponent(
							(this.getNodeParameter('runId', i) as string).trim(),
						);
						const filters = this.getNodeParameter('runResultFilters', i, {}) as IDataObject;
						const qs: IDataObject = {};
						if (typeof filters.sort === 'string' && filters.sort !== '') qs.sort = filters.sort;
						if (filters.onlyNotCheapest === true) qs.onlyNotCheapest = 'true';
						if (typeof filters.minGapCents === 'number' && filters.minGapCents > 0) {
							qs.minGapCents = String(filters.minGapCents);
						}
						if (typeof filters.status === 'string' && filters.status.trim() !== '') {
							qs.status = filters.status.trim();
						}
						if (filters.changedOnly === true) qs.changedOnly = 'true';
						if (typeof filters.offset === 'number' && filters.offset > 0) {
							qs.offset = String(filters.offset);
						}
						if (typeof filters.limit === 'number' && filters.limit > 0) {
							qs.limit = String(filters.limit);
						}
						response = await spanneApiRequest(
							this,
							'GET',
							`/v1/runs/${runId}/results`,
							undefined,
							qs,
						);
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported run operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported resource/operation: ${resource}/${operation}`,
						{ itemIndex: i },
					);
				}

				const executionData = this.helpers.constructExecutionMetaData(
					this.helpers.returnJsonArray(response),
					{ itemData: { item: i } },
				);
				returnData.push(...executionData);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: error instanceof Error ? error.message : String(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
