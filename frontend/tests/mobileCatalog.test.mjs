import test from 'node:test'
import assert from 'node:assert/strict'
import { number, priceFor, productExportRows, safeCsv, stockStatus, valuationLabel } from '../src/lib/mobileCatalog.js'

test('unavailable stock remains unknown and zero is explicitly out of stock', () => {
  assert.equal(stockStatus({ is_stock_item: 1, actual_qty: null }), 'unknown')
  assert.equal(stockStatus({ is_stock_item: 0, actual_qty: 0 }), 'unknown')
  assert.equal(stockStatus({ is_stock_item: 1, actual_qty: 0 }), 'out')
  assert.equal(stockStatus({ is_stock_item: 1, actual_qty: -2 }), 'out')
  assert.equal(number(null), '—')
})
test('headline price prefers the stock unit and retains an explicit selling unit fallback', () => {
  const prices = [{ uom: 'Box', packing_unit: 10, price_list_rate: 800 }, { uom: 'Box', packing_unit: 1, price_list_rate: 900 }, { uom: 'Nos', packing_unit: 0, price_list_rate: 100 }]
  assert.equal(priceFor({ prices, stock_uom: 'Nos' }).price_list_rate, 100)
  assert.equal(priceFor({ prices: [prices[0]], stock_uom: 'Nos' }).uom, 'Box')
})
test('CSV preserves numeric returns but neutralizes spreadsheet formulas in item text', () => {
  assert.equal(safeCsv([['=CMD()', '@SUM(1)', 'a,"b', -12]]), '"\'=CMD()","\'@SUM(1)","a,""b","-12"')
})

test('valuation labels distinguish missing cost, zero, warehouse ranges and currencies', () => {
  assert.equal(valuationLabel(), '—')
  assert.equal(valuationLabel([{ currency: 'LKR', minimum: 0, maximum: 0 }]), 'LKR 0')
  assert.equal(valuationLabel([{ currency: 'LKR', minimum: 0.00012, maximum: 0.00012 }]), 'LKR 0.00012')
  assert.equal(valuationLabel([{ currency: 'LKR', minimum: 400, maximum: 420 }, { currency: 'USD', minimum: 2, maximum: 2 }]), 'LKR 400–420 · USD 2')
})

test('export keeps valuation numeric and per stock unit independently of selling UOM', () => {
  const rows = productExportRows([{ name: 'TEA', item_name: 'Tea', stock_uom: 'Kg', prices: [{ currency: 'LKR', price_list_rate: 100, uom: 'Box' }], valuation_rates: [{ currency: 'LKR', minimum: 0, maximum: 25 }, { currency: 'USD', minimum: 3, maximum: 3 }] }])
  assert.equal(rows.length, 3)
  assert.equal(rows[1][5], 'Box')
  assert.deepEqual(rows[1].slice(8), ['LKR', 0, 25, 'Kg'])
  assert.deepEqual(rows[2].slice(8), ['USD', 3, 3, 'Kg'])
  assert.equal(productExportRows([{ name: 'NO-COST' }])[1][9], undefined)
})
