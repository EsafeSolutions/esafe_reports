export function number(value, digits = 2) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(Number(value))
}

export function priceFor(item) {
  return item.prices?.find(p => !p.uom || p.uom === item.stock_uom) || item.prices?.[0]
}

export function stockStatus(item) {
  if (!item.is_stock_item || item.actual_qty == null) return 'unknown'
  return Number(item.actual_qty) > 0 ? 'in' : 'out'
}

export function valuationLabel(rates = []) {
  return rates.length ? rates.map(rate => `${rate.currency} ${number(rate.minimum, 6)}${rate.maximum !== rate.minimum ? '–' + number(rate.maximum, 6) : ''}`).join(' · ') : '—'
}

export function productExportRows(items) {
  return [['Code', 'Product', 'Category', 'Price', 'Currency', 'Selling UOM', 'Visible actual stock', 'Stock UOM', 'Valuation currency', 'Valuation minimum', 'Valuation maximum', 'Valuation UOM'],
    ...items.flatMap(item => {
      const price = priceFor(item)
      return (item.valuation_rates?.length ? item.valuation_rates : [{}]).map(rate => [item.name, item.item_name, item.item_group, price?.price_list_rate, price?.currency, price?.uom || item.stock_uom, item.actual_qty, item.stock_uom, rate.currency, rate.minimum, rate.maximum, item.stock_uom])
    })]
}

// Product names and item codes are untrusted text when opened in a spreadsheet.
export function safeCsv(rows) {
  return rows.map(row => row.map(value => {
    let s = String(value ?? '')
    if (/^[\s]*[=+@\-]/.test(s) && typeof value !== 'number') s = "'" + s
    return '"' + s.replace(/"/g, '""') + '"'
  }).join(',')).join('\r\n')
}

export async function exportMobileCsv(filename, rows) {
  const content = '\ufeff' + safeCsv(rows)
  if ((window.EsafeNative?.shareCsv || window.webkit?.messageHandlers?.esafeShare) && new TextEncoder().encode(content).length > 2_000_000) throw new Error('Export is too large. Choose a smaller range.')
  // Native shells share a local CSV using their OS share sheet.
  if (window.EsafeNative?.shareCsv) return window.EsafeNative.shareCsv(filename, content)
  if (window.webkit?.messageHandlers?.esafeShare) {
    window.webkit.messageHandlers.esafeShare.postMessage({ filename, content })
    return
  }
  const { downloadFile } = await import('./csv')
  downloadFile(filename, new Blob([content], { type: 'text/csv;charset=utf-8' }))
}
