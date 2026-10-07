/* A stand-in for the MapLibre map (docs/DESIGN.md §8): land on `surface`, water `mapWater`,
   borders `outline`, avatars as markers, greedy clustering. Hand-drawn coarse outlines, no
   tiles, no network. Good enough to judge how matching reads on the map. */
;(function () {
  // Viewport (lng/lat) and a simple equirectangular projection, x scaled by cos(51°).
  const W = 390
  const H = 844
  const LNG0 = 5.4
  const LNG1 = 15.6
  const LAT_MID = 51.2
  const k = W / ((LNG1 - LNG0) * Math.cos((LAT_MID * Math.PI) / 180))
  const Y_MID = 470
  const px = (lng, lat) => [(lng - LNG0) * Math.cos((LAT_MID * Math.PI) / 180) * k, Y_MID - (lat - LAT_MID) * k]

  // Land: the continent south of the coasts (Netherlands, Germany, Denmark, Poland), coarse.
  const LAND = [
    [2, 44], [2, 51.2], [3.6, 51.4], [4.2, 52.2], [4.7, 52.9], [5.4, 53.3], [6.3, 53.45], [7.0, 53.35], [7.3, 53.7], [8.0, 53.72],
    [8.5, 53.55], [8.65, 53.9], [9.0, 53.88], [8.85, 54.3], [8.6, 54.5], [8.65, 54.95], [8.2, 55.4], [8.1, 56.6], [10.6, 57.8],
    [10.3, 56.7], [10.9, 56.4], [10.2, 55.9], [9.8, 55.5], [9.6, 55.1], [9.9, 54.8], [10.05, 54.5], [10.9, 54.37], [11.1, 54.0],
    [11.5, 54.05], [12.1, 54.18], [12.6, 54.45], [13.1, 54.3], [13.4, 54.68], [13.7, 54.3], [14.2, 53.95], [15.5, 54.15], [17, 54.75],
    [18.5, 54.8], [20, 44],
  ]
  const GERMANY = [
    [7.0, 53.35], [7.3, 53.7], [8.0, 53.72], [8.5, 53.55], [8.65, 53.9], [9.0, 53.88], [8.85, 54.3], [8.6, 54.5], [8.65, 54.95], [9.4, 54.83],
    [9.9, 54.8], [10.05, 54.5], [10.9, 54.37], [11.1, 54.0], [11.5, 54.05], [12.1, 54.18], [12.6, 54.45], [13.1, 54.3], [13.4, 54.68],
    [13.7, 54.3], [14.2, 53.95], [14.4, 53.3], [14.1, 52.85], [14.6, 52.35], [14.75, 51.6], [15.0, 51.1], [14.3, 50.88], [13.0, 50.45],
    [12.1, 50.3], [12.5, 49.85], [13.0, 49.3], [13.8, 48.75], [13.0, 48.25], [12.9, 47.7], [12.2, 47.65], [11.0, 47.4], [10.2, 47.3],
    [9.6, 47.53], [8.9, 47.66], [8.6, 47.62], [7.6, 47.58], [7.55, 48.1], [7.8, 48.55], [8.2, 48.97], [7.0, 49.12], [6.4, 49.45],
    [6.1, 50.1], [6.4, 50.32], [6.0, 50.75], [5.9, 51.05], [6.2, 51.45], [5.95, 51.82], [6.8, 51.95], [7.05, 52.4], [7.05, 52.65], [7.2, 53.0],
  ]
  const path = (pts) => 'M' + pts.map(([lng, lat]) => px(lng, lat).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z'
  const bodensee = px(9.35, 47.6)

  const CITY_LABELS = [['Hamburg', 9.99, 53.55], ['Berlin', 13.4, 52.52], ['Köln', 6.96, 50.94], ['München', 11.58, 48.14], ['Leipzig', 12.37, 51.34], ['Frankfurt', 8.68, 50.11], ['Stuttgart', 9.18, 48.78]]

  function landSvg() {
    return `<svg class="land" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <path d="${path(LAND)}" fill="#F7F9FC"/>
      <path d="${path(GERMANY)}" fill="#F7F9FC" stroke="#B6BDCE" stroke-width="1" stroke-dasharray="0"/>
      <ellipse cx="${bodensee[0]}" cy="${bodensee[1]}" rx="9" ry="4" fill="#D5E2F2" transform="rotate(-25 ${bodensee[0]} ${bodensee[1]})"/>
      ${CITY_LABELS.map(([n, lng, lat]) => { const [x, y] = px(lng, lat); return `<text x="${x}" y="${y + 30}" text-anchor="middle" font-family="Poppins" font-size="11" fill="#545A6C" opacity=".8">${n}</text>` }).join('')}
    </svg>`
  }

  /**
   * Draw the members. `fitting(m)` returns true for markers that stay, false for the ones that
   * fade to a small dot; `badge(m)` may add a small count on a marker.
   */
  function render(container, members, { meId, fitting = () => true, badge = () => '', onTap, size = 34 } = {}) {
    container.innerHTML = `<div class="map">${landSvg()}</div>`
    const map = container.querySelector('.map')
    const pts = members.map((m) => ({ m, xy: px(m.lng, m.lat), on: m.id === meId || fitting(m) }))
    // Greedy clustering of the visible markers, best (the order given) first.
    const clusters = []
    for (const p of pts.filter((p) => p.on)) {
      const near = clusters.find((c) => Math.hypot(c.xy[0] - p.xy[0], c.xy[1] - p.xy[1]) < size * 0.8)
      if (near && p.m.id !== meId && near.items[0].m.id !== meId) near.items.push(p)
      else clusters.push({ xy: p.xy, items: [p] })
    }
    for (const p of pts.filter((p) => !p.on)) map.insertAdjacentHTML('beforeend', `<span class="marker ghost" style="left:${p.xy[0]}px;top:${p.xy[1]}px"></span>`)
    for (const c of clusters) {
      const [x, y] = c.xy
      if (c.items.length > 1) {
        const el = P.h(`<button class="marker cluster" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px" aria-label="${c.items.length} Mitglieder">${c.items.length}</button>`)
        el.onclick = () => onTap?.(c.items[0].m)
        map.append(el)
      } else {
        const m = c.items[0].m
        const b = badge(m)
        const el = P.h(`<button class="marker ${m.id === meId ? 'me' : ''}" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px" aria-label="${P.esc(m.name)}, ${P.esc(m.city)}">${P.avatar(m, size)}${b ? `<span class="badge">${b}</span>` : ''}</button>`)
        el.onclick = () => onTap?.(m)
        map.append(el)
      }
    }
  }

  window.PMap = { render, px }
})()
