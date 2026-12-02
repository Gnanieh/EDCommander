// Rasterises resources/icon.svg into resources/icon.ico (16-256 px) and resources/icon.png (512 px).
// Uses Electron's own Chromium to draw the SVG, so no image libraries are needed.
// Run with: npm run icon
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const dir = join(__dirname, '..', 'resources')
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const SMALL = 32 // at or below this, the #detail group is dropped

function svgFor(size) {
  let svg = readFileSync(join(dir, 'icon.svg'), 'utf8')
  if (size <= SMALL) svg = svg.replace(/<g id="detail">[\s\S]*?<\/g>/, '')
  return svg
}

function buildIco(pngs) {
  // ICO with PNG-compressed entries (supported since Windows Vista).
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  const entries = []
  let offset = 6 + 16 * pngs.length
  for (const { size, data } of pngs) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(data.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += data.length
    entries.push(e)
  }
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html,<!doctype html><title>icon</title>')
  // Draw the SVG onto a canvas at exactly `size` px and return the PNG bytes.
  const render = async (size) => {
    const src = 'data:image/svg+xml;base64,' + Buffer.from(svgFor(size)).toString('base64')
    const b64 = await win.webContents.executeJavaScript(`new Promise((ok, fail) => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = c.height = ${size}
        const g = c.getContext('2d')
        g.imageSmoothingQuality = 'high'
        g.drawImage(img, 0, 0, ${size}, ${size})
        ok(c.toDataURL('image/png').split(',')[1])
      }
      img.onerror = () => fail(new Error('SVG failed to load'))
      img.src = ${JSON.stringify(src)}
    })`)
    return Buffer.from(b64, 'base64')
  }
  try {
    const pngs = []
    for (const size of [...ICO_SIZES, 512]) pngs.push({ size, data: await render(size) })
    writeFileSync(join(dir, 'icon.png'), pngs.find((p) => p.size === 512).data)
    writeFileSync(join(dir, 'icon.ico'), buildIco(pngs.filter((p) => p.size <= 256)))
    console.log(`Wrote resources/icon.ico (${ICO_SIZES.join(', ')} px) and resources/icon.png (512 px)`)
    app.exit(0)
  } catch (err) {
    console.error(err)
    app.exit(1)
  }
})
