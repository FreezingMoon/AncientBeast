import { Hono } from 'hono'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp'
import { z } from 'zod'
import { unitData } from '../src/units'
import type { UnitData } from '../src/data'

const app = new Hono()

const mcpServer = new McpServer(
	{ name: 'ancientbeast', version: '0.1.0' },
	{ capabilities: { tools: {} } },
)

mcpServer.registerTool(
	'ping',
	{
		description: 'Check if the Ancient Beast MCP server is reachable.',
		inputSchema: z.object({}),
	},
	async () => ({
		content: [{ type: 'text', text: 'pong' }],
	}),
)

mcpServer.registerTool(
	'getUnit',
	{
		description: "Look up an Ancient Beast unit's data by name (cost, realm, level, vitals, abilities).",
		inputSchema: z.object({
			name: z.string().describe('Unit name, e.g. Snow Bunny or Dark Priest'),
		}),
	},
	async ({ name }) => {
		const unit = unitData.find((u) => u.name.toLowerCase() === name.toLowerCase())
		if (!unit) {
			return {
				content: [{ type: 'text', text: `No unit found named "${name}"` }],
				isError: true,
			}
		}
		return {
			content: [
				{
					type: 'text',
					text: JSON.stringify(
						{
							id: unit.id,
							name: unit.name,
							realm: unit.realm,
							level: unit.level,
							playable: unit.playable,
							vitals: unit.vitals,
							masteries: unit.masteries,
							ability: unit.ability_info,
						},
						null,
						2,
					),
				},
			],
		}
	},
)

mcpServer.registerTool(
	'listUnits',
	{
		description: 'List Ancient Beast units, optionally filtered by realm (e.g. A, E, G).',
		inputSchema: z.object({
			realm: z.string().optional().describe('Single-letter realm code to filter by'),
		}),
	},
	async ({ realm }) => {
		let units = unitData as unknown as UnitData[]
		if (realm) {
			units = units.filter((u) => u.realm === realm)
		}
		const list = units.map((u) => ({ id: u.id, name: u.name, realm: u.realm, level: u.level }))
		return {
			content: [{ type: 'text', text: JSON.stringify(list, null, 2) }],
		}
	},
)

mcpServer.registerTool(
	'getAbilities',
	{
		description: "Get a unit's ability description and effects.",
		inputSchema: z.object({
			name: z.string().describe('Unit name, e.g. Infernal'),
		}),
	},
	async ({ name }) => {
		const unit = unitData.find((u) => u.name.toLowerCase() === name.toLowerCase())
		if (!unit) {
			return {
				content: [{ type: 'text', text: `No unit found named "${name}"` }],
				isError: true,
			}
		}
		return {
			content: [{ type: 'text', text: JSON.stringify(unit.ability_info, null, 2) }],
		}
	},
)

const transport = new WebStandardStreamableHTTPServerTransport()

mcpServer.connect(transport).catch(console.error)

app.all('/mcp', async (c) => {
	return transport.handleRequest(c.req.raw)
})

export default app
