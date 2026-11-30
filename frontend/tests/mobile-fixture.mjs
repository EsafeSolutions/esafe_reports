// Local browser QA only. Values are fixtures, never used by the production app.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const publicDir = path.join(root, 'lumen_reports/public')
export const fixture = {
  connected: true,
  denied: false,
  offline: false,
  preferences: null,
  requests: [],
  catalogPartial: false,
  valuationDenied: false,
  accountingMode: 'ready',
  liveSalesAmount: 284650,
  paymentsDenied: false,
  shiftStatus: 'Open',
  aiConfigured: true,
  aiStatusFailure: false,
  aiMode: 'ready',
}
const products = [
  ['TEA100', 'Tea 100g', 'Beverages', 1250, 24],
  ['RICE01', 'Basmati rice 1kg', 'Groceries', 640, 48],
  ['COCOIL1L', 'Coconut oil 1L', 'Groceries', 1800, 56],
  ['MILK400', 'Milk powder 400g', 'Dairy', 950, 0],
  ...Array.from({ length: 21 }, (_, i) => [`ITEM${i + 1}`, `Product ${i + 1}`, 'Groceries', 100 + i, i + 1]),
].map(([name, item_name, item_group, rate, qty], index) => ({
  name, item_name, item_group, stock_uom: 'Nos', is_stock_item: 1,
  actual_qty: qty,
  prices: [{ item_code: name, price_list_rate: rate, currency: 'LKR', uom: 'Nos', min_qty: 0 }],
  stock: [{ warehouse: 'Main Warehouse', actual_qty: qty, reserved_qty: 2, ordered_qty: 10, projected_qty: qty + 8 }],
  valuation_rates: index === 4 ? [] : [{ currency: 'LKR', minimum: [780, 400, 1100, 0][index] ?? 60, maximum: index === 1 ? 420 : ([780, 400, 1100, 0][index] ?? 60) }],
}))
const status = {
  contract: 3,
  product: 'Esafe BLABS',
  reports_api: true,
  pos_installed: true,
  can_read_source: true,
  dashboard_exists: true,
  can_view: true,
  can_create: true,
  reason: null,
  license: 'licensed',
  slug: 'lumenpos-sales',
  url: '/lumen/dashboard/lumenpos-sales',
  embed_url: '/lumen/embed/lumenpos-sales',
}
const definitions = [
  ['net_sales', 'Net Sales', 'Number Card'],
  ['invoices', 'Invoices', 'Number Card'],
  ['avg_basket', 'Average Basket', 'Number Card'],
  ['returns', 'Returns', 'Number Card'],
  ['sales_by_day', 'Sales by Day', 'Line Chart'],
  ['by_outlet', 'Sales by Outlet', 'Horizontal Bar'],
  ['payment_mix', 'Payment Mix', 'Donut Chart'],
  ['top_items', 'Top Items', 'Horizontal Bar'],
]
const dashboard = {
  name: 'POS Sales',
  title: 'POS Sales',
  slug: 'lumenpos-sales',
  auto_refresh: true,
  can_edit: true,
  layout: [],
  filters: [
    {
      name: 'posting_date',
      fieldtype: 'Date Range',
      label: 'Date',
      default: 'this_month',
    },
    {
      name: 'pos_profile',
      fieldtype: 'Link',
      label: 'Outlet',
      link_doctype: 'POS Profile',
    },
  ],
  widgets: definitions.map(([widget_id, title, widget_type]) => ({
    widget_id,
    title,
    widget_type,
    style: {},
    linked_filters: {
      posting_date: 'posting_date',
      pos_profile: 'pos_profile',
    },
    query: {
      doctype: 'POS Invoice',
      aggregate: { function: 'sum', field: 'grand_total' },
      ...(widget_type !== 'Number Card'
        ? {
            group_by: {
              field:
                widget_id === 'sales_by_day' ? 'posting_date' : 'pos_profile',
              ...(widget_id === 'sales_by_day' ? { time_grain: 'day' } : {}),
            },
          }
        : {}),
    },
  })),
}
const mime = {
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.html': 'text/html',
}

export function startFixtureServer(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost')
      if (url.pathname === '/socket.io/') {
        res.writeHead(503)
        res.end()
        return
      }
      if (url.pathname === '/api/method/lumen_reports.pwa.service_worker') {
        const { version } = JSON.parse(
          await readFile(path.join(publicDir, 'frontend/version.json'), 'utf8'),
        )
        res.writeHead(200, {
          'Content-Type': 'application/javascript',
          'Service-Worker-Allowed': '/esafe-report/',
          'Cache-Control': 'no-store',
        })
        res.end(
          (await readFile(path.join(publicDir, 'pwa/sw.js'), 'utf8')).replace(
            '__LUMEN_BUILD__',
            version,
          ),
        )
        return
      }
      if (url.pathname.startsWith('/api/method/')) {
        let data = Object.fromEntries(url.searchParams)
        if (req.method === 'POST') {
          let body = ''
          for await (const part of req) body += part
          data = {
            ...data,
            ...(body.startsWith('{')
              ? JSON.parse(body)
              : Object.fromEntries(new URLSearchParams(body))),
          }
        }
        const method = url.pathname.slice('/api/method/'.length)
        fixture.requests.push({
          method,
          verb: req.method,
          data,
          csrf: req.headers['x-frappe-csrf-token'],
        })
        res.setHeader('Content-Type', 'application/json')
        if (fixture.offline) {
          res.writeHead(503)
          res.end('{}')
          return
        }
        if (
          fixture.denied &&
          /get_dashboard|run_widget|get_context|mobile_catalog|mobile_accounting/.test(method)
        ) {
          res.writeHead(403)
          res.end('{}')
          return
        }
        let message = {}
        if (method === 'lumen_reports.ai.get_ai_status') {
          if (fixture.aiStatusFailure) {
            res.writeHead(503)
            res.end(JSON.stringify({ _server_messages: JSON.stringify([JSON.stringify({ message: 'Could not load AI settings.' })]) }))
            return
          }
          message = { configured: fixture.aiConfigured, source: fixture.aiConfigured ? 'site' : null, model: 'fixture-model', personal_configured: false, site_configured: fixture.aiConfigured, is_admin: false }
        }
        else if (method === 'lumen_reports.insights.discuss') {
          if (fixture.aiMode === 'denied' || fixture.aiMode === 'quota') {
            res.writeHead(fixture.aiMode === 'denied' ? 403 : 429)
            res.end(JSON.stringify({ _server_messages: JSON.stringify([JSON.stringify({ message: fixture.aiMode === 'denied' ? 'You need reporting access to use Insights chat.' : 'AI quota reached. Try again later.' })]) }))
            return
          }
          message = fixture.aiMode === 'malformed' ? {} : fixture.aiMode === 'clarify'
            ? { text: 'Which item code and price list should I check?', evidence: [] }
            : { text: 'Today’s submitted POS net sales are LKR 284,650, after returns and before tax.', evidence: [{ query: { doctype: 'POS Invoice', aggregate: { function: 'sum', field: 'base_net_total' }, filters: [['docstatus', '=', 1], ['posting_date', '=', '2026-11-30']] }, value: 284650 }, { query: { doctype: 'Bin', aggregate: { function: 'sum', field: 'actual_qty' }, group_by: { field: 'warehouse' }, filters: [] }, rows: [{ label: 'Main Warehouse', value: 24 }], partial: true }] }
        }
        else if (method === 'lumen_reports.mobile.get_context')
          message = {
            connection: {
              ...status,
              ...(fixture.connected
                ? {}
                : {
                    dashboard_exists: false,
                    can_view: false,
                    reason: 'not_set_up',
                  }),
            },
            currency: 'LKR',
            user: 'Administrator',
          }
        else if (method === 'lumen_reports.mobile_accounting.get_companies') message = fixture.accountingMode === 'empty' ? [] : [{ name: 'Esafe', default_currency: 'LKR' }, { name: 'Esafe US', default_currency: 'USD' }]
        else if (method === 'lumen_reports.mobile_accounting.get_summary') {
          const loss = fixture.accountingMode === 'loss'
          message = {
            company: data.company, currency: data.company === 'Esafe US' ? 'USD' : 'LKR', from_date: data.from_date, to_date: data.to_date, inventory_as_of: '2026-11-29',
            profit_loss: fixture.accountingMode === 'restricted' ? null : { revenue: 284650, cost_of_goods_sold: 170790, gross_profit: 113860, expenses: loss ? 130000 : 28465, net_profit: loss ? -16140 : 85395, net_margin: loss ? -5.67 : 30 },
            balances: { cash_and_bank: 425000, receivables: 128500, payables: 94250 }, inventory: { value: 1248500 },
            errors: fixture.accountingMode === 'restricted' ? { profit_loss: 'Unavailable with your current permissions.' } : {},
          }
        }
        else if (method === 'lumen_reports.mobile_catalog.get_options') message = {
          categories: ['Beverages', 'Groceries', 'Dairy'].map(name => ({ name })),
          warehouses: [{ name: 'Main Warehouse' }, { name: 'Showroom' }],
          price_lists: [{ name: 'Standard Selling', currency: 'LKR' }, { name: 'Wholesale', currency: 'LKR' }], errors: {},
        }
        else if (method === 'lumen_reports.mobile_catalog.get_products') {
          const term = (data.search || '').toLowerCase()
          const matches = products.filter(item => (!data.category || item.item_group === data.category) && (!term || `${item.name} ${item.item_name}`.toLowerCase().includes(term) || (term === '123456789' && item.name === 'TEA100')))
          const start = Number(data.start || 0)
          message = { items: matches.slice(start, start + 20).map(item => {
            const valuations = fixture.valuationDenied ? [] : data.warehouse === 'Showroom' ? [{ currency: 'LKR', minimum: 820, maximum: 820 }] : item.valuation_rates
            return { ...item, prices: data.price_list ? item.prices.map(p => ({ ...p, price_list_rate: p.price_list_rate * (data.price_list === 'Wholesale' ? .8 : 1) })) : [], actual_qty: data.warehouse === 'Showroom' ? 0 : item.actual_qty, valuation_rates: valuations, stock: item.stock.map(bin => ({ ...bin, warehouse: data.warehouse || bin.warehouse, ...(valuations.length ? { valuation_currency: valuations[0].currency, valuation_rate: valuations[0].minimum } : {}) })) }
          }), start, limit: 20, has_more: start + 20 < matches.length, partial: false, errors: {} }
        }
        else if (method === 'lumen_reports.mobile_sales.get_summary') {
          const factor = data.pos_profile ? .5 : 1
          const total = fixture.liveSalesAmount * factor
          message = {
            currency: 'LKR', partial: fixture.catalogPartial, messages: fixture.paymentsDenied ? ['Payment totals are unavailable with your current permissions.'] : [],
            net_sales: total, total_sales: total * 1.1, invoices: 126, returns: 5400 * factor, return_count: 3, average_basket: (total + 5400 * factor) / 126,
            sources: [{ doctype: 'POS Invoice', net_sales: total * .8, invoices: 100 }, { doctype: 'Sales Invoice', net_sales: total * .2, invoices: 29 }],
            payments_available: !fixture.paymentsDenied,
            payment_totals: fixture.paymentsDenied ? { cash: null, card: null, bank: null, other: null } : { cash: 142325 * factor, card: 99627.5 * factor, bank: 28465 * factor, other: 14232.5 * factor },
            payments: fixture.paymentsDenied ? [] : [{ mode: 'Cash', bucket: 'cash', amount: 142325 * factor }, { mode: 'Visa Card', bucket: 'card', amount: 99627.5 * factor }, { mode: 'Bank transfer', bucket: 'bank', amount: 28465 * factor }, { mode: 'Mobile wallet', bucket: 'other', amount: 14232.5 * factor }],
            shifts: [{ key: 'POS Register Session:REG-0012', name: 'REG-0012', status: fixture.shiftStatus, net_sales: total * .6, invoices: 78, returns: 1000 }, { key: 'POS Register Session:REG-0011', name: 'REG-0011', status: 'Closed', net_sales: total * .4, invoices: 51, returns: 4400 }],
          }
        }
        else if (method === 'lumen_reports.mobile_catalog.get_sales') {
          const categories = [['Groceries', 142325], ['Beverages', 56930], ['Household', 42700], ['Personal care', 42695]]
          const factor = data.pos_profile ? .5 : 1
          const rows = data.group_by === 'product'
            ? products.filter(p => !data.category || p.item_group === data.category).slice(0, 4).map(p => ({ key: p.name, label: p.item_name, amount: p.prices[0].price_list_rate * 10 * factor, quantity: 10, uom: 'Nos' }))
            : categories.map(([key, amount]) => ({ key, label: key, amount: amount * factor, quantity: 0, uom: '' }))
          message = { rows, currency: 'LKR', group_by: data.group_by, net_sales: rows.reduce((sum, row) => sum + row.amount, 0), partial: fixture.catalogPartial }
        }
        else if (method.endsWith('get_status')) message = status
        else if (method.endsWith('ensure_dashboard')) {
          fixture.connected = true
          message = { status: 'ready', created: true }
        } else if (method.endsWith('get_dashboard')) message = dashboard
        else if (method.endsWith('get_dashboards'))
          message = { dashboards: [], can_create: true }
        else if (method.endsWith('get_link_options'))
          message = ['SHOWROOM · Esafe', 'CITY CENTRE · Esafe']
            .filter((label) =>
              label.toLowerCase().includes((data.txt || '').toLowerCase()),
            )
            .map((label) => ({ value: label, label }))
        else if (method.endsWith('run_widget')) {
          const filters =
            typeof data.filter_values === 'string'
              ? JSON.parse(data.filter_values)
              : data.filter_values || {}
          const factor = filters.pos_profile ? 0.5 : 1
          const numbers = {
            net_sales: 284650,
            invoices: 128,
            avg_basket: 2223.83,
            returns: -4500,
          }
          if (data.widget_id in numbers)
            message = {
              result_type: 'number',
              value: numbers[data.widget_id] * factor,
            }
          else if (data.widget_id === 'sales_by_day')
            message = {
              result_type: 'series',
              labels: [
                '2026-11-20',
                '2026-11-21',
                '2026-11-22',
                '2026-11-23',
                '2026-11-24',
                '2026-11-25',
                '2026-11-26',
              ],
              values: [
                65000, 125000, 160000, 140000, 200000, 260000, 230000,
              ].map((n) => n * factor),
            }
          else
            message = {
              result_type: 'series',
              labels:
                data.widget_id === 'payment_mix'
                  ? ['Cash', 'Card', 'Bank transfer']
                  : ['Showroom', 'City centre', 'Online'],
              values: [160000, 84000, 40650].map((n) => n * factor),
            }
        } else if (method.endsWith('notifications.get_settings'))
          message = {
            configured: true,
            public_key: 'B' + 'A'.repeat(86),
            device: fixture.preferences,
          }
        else if (method.endsWith('notifications.get_feed')) message = []
        else if (method.endsWith('notifications.subscribe')) {
          fixture.preferences = {
            enabled: true,
            ...(typeof data.preferences === 'string'
              ? JSON.parse(data.preferences)
              : data.preferences),
          }
          message = fixture.preferences
        } else if (method.endsWith('notifications.unsubscribe')) {
          fixture.preferences = null
          message = { enabled: false }
        } else if (method.endsWith('notifications.send_test'))
          message = { queued: true }
        else if (method.endsWith('get_license_notice')) message = { notice: '' }
        res.end(JSON.stringify({ message }))
        return
      }
      if (url.pathname.startsWith('/assets/lumen_reports/')) {
        const file = path.resolve(
          publicDir,
          decodeURIComponent(
            url.pathname.slice('/assets/lumen_reports/'.length),
          ),
        )
        if (!file.startsWith(publicDir + path.sep)) {
          res.writeHead(403)
          res.end()
          return
        }
        res.setHeader(
          'Content-Type',
          mime[path.extname(file)] || 'application/octet-stream',
        )
        res.end(await readFile(file))
        return
      }
      let html = await readFile(
        path.join(root, 'lumen_reports/www/lumen.html'),
        'utf8',
      )
      html = html.replace(
        /<script>\s*\{% for key in boot %\}[\s\S]*?<\/script>/,
        '<script>window.csrf_token="fixture-csrf";window.site_name="osaka.cloud.esafe.lk";window.lumen_brand={organization:"Osaka City",can_manage:true};</script>',
      )
      res.setHeader('Content-Type', 'text/html')
      res.end(html)
    } catch (error) {
      console.error(error)
      res.writeHead(500)
      res.end('Fixture error')
    }
  })
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => resolve(server)),
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const server = await startFixtureServer(
    Number(process.env.MOBILE_PREVIEW_PORT || 4173),
  )
  console.log(
    `Mobile fixture preview: http://127.0.0.1:${server.address().port}/esafe-report/mobile`,
  )
}
