// Behavior for /scryway/: the driving scene and the sample brief.
(function () {
  'use strict'
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  // ---- Driving scene ----
  // Ported from Scryway's web/src/components/DrivingAnimation.tsx: the same road, scenery and
  // car. The one difference is that the view is as wide as its container, so it can run edge to
  // edge. A top-down map scrolls past while a car follows a winding highway; the scene is one
  // tile, TILE wide, repeated so it scrolls forever without a visible seam.
  var TILE = 480
  var VIEW_H = 120
  var SPEED = 55 // map pixels per second
  var RIVER_X = 300
  var TOWN_X = 395
  var GRID = 48
  var LANE_OFFSET = 3
  var SVG_NS = 'http://www.w3.org/2000/svg'

  function roadY(x) {
    var t = (2 * Math.PI * x) / TILE
    return VIEW_H / 2 + 22 * Math.sin(t) + 9 * Math.sin(2 * t + 1.1)
  }

  function roadSlope(x) {
    var k = (2 * Math.PI) / TILE
    var t = k * x
    return 22 * k * Math.cos(t) + 18 * k * Math.cos(2 * t + 1.1)
  }

  function pathThrough(fromX, toX, step, shift) {
    var points = []
    for (var x = fromX; x <= toX + 0.001; x += step) points.push((x - shift).toFixed(1) + ',' + roadY(x).toFixed(1))
    return 'M' + points.join('L')
  }

  // Seeded so the scenery is the same on every load and every tile.
  function seeded(seed) {
    var s = seed
    return function () {
      s = (s * 16807) % 2147483647
      return (s - 1) / 2147483646
    }
  }

  function tileMarkup() {
    var rand = seeded(7)
    var out = '<g class="drive-grid">'
    var i, x, y
    for (i = 0; i < TILE / GRID; i++) out += '<line x1="' + i * GRID + '" x2="' + i * GRID + '" y1="0" y2="' + VIEW_H + '"/>'
    for (i = 1; i < 4; i++) out += '<line x1="0" x2="' + TILE + '" y1="' + i * 30 + '" y2="' + i * 30 + '"/>'
    out += '</g>'

    var trees = ''
    for (var planted = 0; planted < 34;) {
      x = rand() * TILE
      y = rand() * VIEW_H
      if (Math.abs(y - roadY(x)) > 14 && Math.abs(x - RIVER_X) > 16 && Math.abs(x - TOWN_X) > 36) {
        trees += '<circle class="drive-tree" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (2 + rand() * 2.5).toFixed(1) + '"/>'
        planted++
      }
    }
    ;[[70, true], [215, false], [420, true]].forEach(function (c) {
      var cy = c[1] ? 16 + rand() * 10 : VIEW_H - 18 - rand() * 10
      for (var ring = 0; ring < 3; ring++) {
        out += '<ellipse class="drive-contour" cx="' + c[0] + '" cy="' + cy.toFixed(1) + '" rx="' + (16 + ring * 11) + '" ry="' + (8 + ring * 6) + '"/>'
      }
    })
    var river = []
    for (y = -4; y <= VIEW_H + 4; y += 4) river.push((RIVER_X + 9 * Math.sin(y / 14)).toFixed(1) + ',' + y)
    out += '<path class="drive-river" d="M' + river.join('L') + '"/>' + trees

    var side = roadY(TOWN_X) > VIEW_H / 2 ? -1 : 1
    for (i = 0; i < 7; i++) {
      x = TOWN_X - 26 + i * 8 + rand() * 3
      y = roadY(x) + side * (11 + rand() * 12) - (side < 0 ? 6 : 0)
      out += '<rect class="drive-town" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (4 + rand() * 3).toFixed(1) +
        '" height="' + (4 + rand() * 3).toFixed(1) + '" rx="0.8"/>'
    }
    return out
  }

  var CAR = '<path class="drive-beam" d="M9,-3 L30,-10 L30,10 L9,3 Z"/>' +
    '<rect class="drive-car-shadow" x="-8.5" y="-4" width="18" height="10" rx="3"/>' +
    '<rect class="drive-car" x="-9" y="-5" width="18" height="10" rx="3"/>' +
    '<rect class="drive-glass" x="1.5" y="-3.8" width="3.6" height="7.6" rx="1"/>' +
    '<rect class="drive-glass" x="-6.5" y="-3.5" width="2.4" height="7" rx="0.8"/>'

  function drivingScene(host) {
    var svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('focusable', 'false')
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice')
    host.insertBefore(svg, host.firstChild)
    var viewW, carX, world, car, trail
    var offset = 0
    var tile = tileMarkup()

    function layout() {
      var box = host.getBoundingClientRect()
      if (!box.width || !box.height) return
      viewW = Math.max(200, VIEW_H * (box.width / box.height))
      carX = viewW * 0.39
      var tiles = ''
      for (var x = 0; x < viewW + TILE; x += TILE) tiles += '<g transform="translate(' + x + ' 0)">' + tile + '</g>'
      var road = pathThrough(-20, viewW + TILE + 20, 4, 0)
      svg.setAttribute('viewBox', '0 0 ' + viewW.toFixed(1) + ' ' + VIEW_H)
      svg.innerHTML = '<g>' + tiles + '<path class="drive-road-casing" d="' + road + '"/><path class="drive-road" d="' + road +
        '"/><path class="drive-road-line" d="' + road + '"/></g><path class="drive-trail"/><g>' + CAR + '</g>'
      world = svg.children[0]
      trail = svg.children[1]
      car = svg.children[2]
      draw()
    }

    function draw() {
      var worldX = offset + carX
      var angle = Math.atan(roadSlope(worldX))
      // The right-hand side of a car heading +x is +y on screen.
      var x = carX - Math.sin(angle) * LANE_OFFSET
      var y = roadY(worldX) + Math.cos(angle) * LANE_OFFSET
      world.setAttribute('transform', 'translate(' + -offset + ' 0)')
      car.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' + ((angle * 180) / Math.PI).toFixed(2) + ')')
      trail.setAttribute('d', pathThrough(offset, worldX, 4, offset))
    }

    var raf = 0
    var last = null
    var visible = true
    function tick(now) {
      if (last !== null) offset = (offset + (Math.min(now - last, 100) / 1000) * SPEED) % TILE
      last = now
      if (world) draw()
      raf = requestAnimationFrame(tick)
    }
    function update() {
      var run = visible && !reducedMotion.matches
      if (run && !raf) {
        last = null
        raf = requestAnimationFrame(tick)
      } else if (!run && raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    }

    layout()
    new ResizeObserver(layout).observe(host)
    new IntersectionObserver(function (entries) {
      visible = entries[entries.length - 1].isIntersecting
      update()
    }).observe(host)
    reducedMotion.addEventListener('change', update)
    update()
  }

  document.querySelectorAll('[data-driving]').forEach(drivingScene)

  // ---- Sample brief ----
  // Without this script the page shows all three days one after another.
  var brief = document.querySelector('[data-brief]')
  if (!brief) return
  var progress = brief.querySelector('[data-progress]')
  var result = brief.querySelector('[data-result]')
  var replay = brief.querySelector('[data-replay]')
  var tabs = Array.prototype.slice.call(brief.querySelectorAll('[role="tab"]'))
  var panels = tabs.map(function (tab) { return document.getElementById(tab.getAttribute('aria-controls')) })
  var steps = Array.prototype.slice.call(progress.querySelectorAll('.step'))
  var routeDays = Array.prototype.slice.call(brief.querySelectorAll('.route-day'))
  var STEP_MS = [500, 750, 600, 650, 600, 900, 1500]
  var ICONS = { pending: '○', running: '●', done: '✓' }
  var timer = 0

  function selectDay(index, focus) {
    tabs.forEach(function (tab, i) {
      tab.setAttribute('aria-selected', String(i === index))
      tab.tabIndex = i === index ? 0 : -1
      panels[i].hidden = i !== index
      routeDays[i].classList.toggle('selected', i === index)
    })
    if (focus) tabs[index].focus()
  }

  function setStep(step, state) {
    step.className = 'step step-' + state
    step.firstElementChild.textContent = ICONS[state]
  }

  function showResult() {
    clearTimeout(timer)
    progress.hidden = true
    result.hidden = false
    brief.classList.add('briefed')
  }

  function play() {
    clearTimeout(timer)
    if (reducedMotion.matches) return showResult()
    // Hold the panel's height so the page below doesn't jump when the brief comes back.
    progress.parentElement.style.minHeight = progress.parentElement.offsetHeight + 'px'
    result.hidden = true
    progress.hidden = false
    brief.classList.remove('briefed')
    steps.forEach(function (step) { setStep(step, 'pending') })
    var i = 0
    ;(function next() {
      if (i > 0) setStep(steps[i - 1], 'done')
      if (i === steps.length) {
        timer = setTimeout(showResult, 500)
        return
      }
      setStep(steps[i], 'running')
      timer = setTimeout(next, STEP_MS[i++] || 700)
    })()
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { selectDay(i) })
    tab.addEventListener('keydown', function (e) {
      var move = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!move) return
      e.preventDefault()
      selectDay((i + move + tabs.length) % tabs.length, true)
    })
  })
  replay.addEventListener('click', function () {
    selectDay(0)
    play()
  })

  brief.classList.add('interactive')
  selectDay(0)
  brief.classList.add('briefed')
  if (!reducedMotion.matches) {
    // Run once, the first time the brief is properly in view.
    var seen = new IntersectionObserver(function (entries) {
      if (!entries.some(function (e) { return e.isIntersecting })) return
      seen.disconnect()
      play()
    }, { threshold: 0.35 })
    seen.observe(brief.querySelector('.brief-panel'))
  }
})()
