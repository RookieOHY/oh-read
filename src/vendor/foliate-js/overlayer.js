const createSVGElement = tag =>
    document.createElementNS('http://www.w3.org/2000/svg', tag)

export class Overlayer {
    #svg = createSVGElement('svg')
    #map = new Map()
    constructor() {
        Object.assign(this.#svg.style, {
            position: 'absolute', top: '0', left: '0',
            width: '100%', height: '100%',
            pointerEvents: 'none',
        })
    }
    get element() {
        return this.#svg
    }
    add(key, range, draw, options) {
        if (this.#map.has(key)) this.remove(key)
        if (typeof range === 'function') range = range(this.#svg.getRootNode())
        const rects = range.getClientRects()
        const element = draw(rects, options)
        this.#svg.append(element)
        this.#map.set(key, { range, draw, options, element, rects })
    }
    remove(key) {
        if (!this.#map.has(key)) return
        this.#svg.removeChild(this.#map.get(key).element)
        this.#map.delete(key)
    }
    redraw() {
        for (const obj of this.#map.values()) {
            const { range, draw, options, element } = obj
            this.#svg.removeChild(element)
            const rects = range.getClientRects()
            const el = draw(rects, options)
            this.#svg.append(el)
            obj.element = el
            obj.rects = rects
        }
    }
    hitTest({ x, y }) {
        const arr = Array.from(this.#map.entries())
        // loop in reverse to hit more recently added items first
        for (let i = arr.length - 1; i >= 0; i--) {
            const [key, obj] = arr[i]
            for (const { left, top, right, bottom } of obj.rects)
                if (top <= y && left <= x && bottom > y && right > x)
                    return [key, obj.range]
            // 画在选区外的附加标记（如「注」字）可用 data-hit-area 声明可点区域
            const el = obj.element
            const hitArea = el?.matches?.('[data-hit-area]')
                ? el
                : el?.querySelector?.('[data-hit-area]')
            if (hitArea) {
                const { left, top, right, bottom } = hitArea.getBoundingClientRect()
                if (top <= y && left <= x && bottom > y && right > x)
                    return [key, obj.range]
            }
        }
        return []
    }
    static underline(rects, options = {}) {
        const { color = 'red', width: strokeWidth = 2, writingMode } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', color)
        if (writingMode === 'vertical-rl' || writingMode === 'vertical-lr')
            for (const { right, top, height } of rects) {
                const el = createSVGElement('rect')
                el.setAttribute('x', right - strokeWidth)
                el.setAttribute('y', top)
                el.setAttribute('height', height)
                el.setAttribute('width', strokeWidth)
                g.append(el)
            }
        else for (const { left, bottom, width } of rects) {
            const el = createSVGElement('rect')
            el.setAttribute('x', left)
            el.setAttribute('y', bottom - strokeWidth)
            el.setAttribute('height', strokeWidth)
            el.setAttribute('width', width)
            g.append(el)
        }
        return g
    }
    static dashed(rects, options = {}) {
        const { color = 'red', width: strokeWidth = 2, writingMode } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', 'none')
        g.setAttribute('stroke', color)
        g.setAttribute('stroke-width', strokeWidth)
        g.setAttribute('stroke-linecap', 'round')
        g.setAttribute('stroke-dasharray', `${strokeWidth * 2.6} ${strokeWidth * 3.2}`)
        const vertical = writingMode === 'vertical-rl' || writingMode === 'vertical-lr'
        for (const { left, right, top, bottom, width, height } of rects) {
            if (vertical ? height <= 0 : width <= 0) continue
            const el = createSVGElement('line')
            if (vertical) {
                const x = right - strokeWidth / 2
                el.setAttribute('x1', x)
                el.setAttribute('x2', x)
                el.setAttribute('y1', top)
                el.setAttribute('y2', top + height)
            } else {
                const y = bottom - strokeWidth / 2
                el.setAttribute('x1', left)
                el.setAttribute('x2', left + width)
                el.setAttribute('y1', y)
                el.setAttribute('y2', y)
            }
            g.append(el)
        }
        return g
    }
    static strikethrough(rects, options = {}) {
        const { color = 'red', width: strokeWidth = 2, writingMode } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', color)
        if (writingMode === 'vertical-rl' || writingMode === 'vertical-lr')
            for (const { right, left, top, height } of rects) {
                const el = createSVGElement('rect')
                el.setAttribute('x', (right + left) / 2)
                el.setAttribute('y', top)
                el.setAttribute('height', height)
                el.setAttribute('width', strokeWidth)
                g.append(el)
            }
        else for (const { left, top, bottom, width } of rects) {
            const el = createSVGElement('rect')
            el.setAttribute('x', left)
            el.setAttribute('y', (top + bottom) / 2)
            el.setAttribute('height', strokeWidth)
            el.setAttribute('width', width)
            g.append(el)
        }
        return g
    }
    static squiggly(rects, options = {}) {
        const { color = 'red', width: strokeWidth = 2, writingMode } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', 'none')
        g.setAttribute('stroke', color)
        g.setAttribute('stroke-width', strokeWidth)
        const block = strokeWidth * 1.5
        if (writingMode === 'vertical-rl' || writingMode === 'vertical-lr')
            for (const { right, top, height } of rects) {
                const el = createSVGElement('path')
                const n = Math.round(height / block / 1.5)
                const inline = height / n
                const ls = Array.from({ length: n },
                    (_, i) => `l${i % 2 ? -block : block} ${inline}`).join('')
                el.setAttribute('d', `M${right} ${top}${ls}`)
                g.append(el)
            }
        else for (const { left, bottom, width } of rects) {
            const el = createSVGElement('path')
            const n = Math.round(width / block / 1.5)
            const inline = width / n
            const ls = Array.from({ length: n },
                (_, i) => `l${inline} ${i % 2 ? block : -block}`).join('')
            el.setAttribute('d', `M${left} ${bottom}${ls}`)
            g.append(el)
        }
        return g
    }
    static highlight(rects, options = {}) {
        const { color = 'red' } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', color)
        g.style.opacity = 'var(--overlayer-highlight-opacity, .3)'
        g.style.mixBlendMode = 'var(--overlayer-highlight-blend-mode, normal)'
        for (const { left, top, height, width } of rects) {
            const el = createSVGElement('rect')
            el.setAttribute('x', left)
            el.setAttribute('y', top)
            el.setAttribute('height', height)
            el.setAttribute('width', width)
            g.append(el)
        }
        return g
    }
    static highlighter(rects, options = {}) {
        const { color = 'red', writingMode } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', color)
        g.style.opacity = 'var(--overlayer-highlighter-opacity, .36)'
        g.style.mixBlendMode = 'var(--overlayer-highlighter-blend-mode, normal)'
        const vertical = writingMode === 'vertical-rl' || writingMode === 'vertical-lr'
        const rounded = value => Math.round(value * 100) / 100
        const noise = value => {
            const x = Math.sin(value * 12.9898) * 43758.5453
            return x - Math.floor(x)
        }
        let index = 0
        for (const { left, top, width, height } of rects) {
            index++
            if (width <= 0 || height <= 0) continue
            const length = vertical ? height : width
            const cross = vertical ? width : height
            const seed = left * 0.113 + top * 0.271 + width * 0.071
                + height * 0.137 + index * 1.93
            // 比行盒窄的一笔，压在字的下半部；线宽随行高走，不按 em 写死
            const thickness = Math.min(cross * 0.82, Math.max(1.5, cross * 0.42))
            const center = cross * (vertical ? 0.58 : 0.64)
            const tilt = (noise(seed) - 0.5) * cross * 0.09
            const overhang = Math.min(2.5, length * 0.02)
            const toXY = (u, v) => vertical ? [left + v, top + u] : [left + u, top + v]
            const swash = (from, to, shift, thicknessScale, wobbleScale, salt) => {
                const rand = offset => noise(seed + salt + offset)
                const span = to - from
                const centerA = center + tilt * 0.5 + shift
                    + (rand(1) - 0.5) * thickness * 0.06
                const centerB = center - tilt * 0.5 + shift
                    + (rand(2) - 0.5) * thickness * 0.06
                const halfA = thickness * thicknessScale * (0.46 + rand(3) * 0.08)
                const halfB = thickness * thicknessScale * (0.46 + rand(4) * 0.08)
                const cap = thickness * thicknessScale * 0.68
                const topMid = (centerA - halfA + centerB - halfB) / 2
                    + (rand(5) - 0.5) * thickness * wobbleScale
                const bottomMid = (centerA + halfA + centerB + halfB) / 2
                    + (rand(6) - 0.5) * thickness * wobbleScale
                const point = (u, v) => {
                    const [x, y] = toXY(u, v)
                    return `${rounded(x)} ${rounded(y)}`
                }
                return [
                    'M', point(from, centerA - halfA),
                    'Q', point(from + span * 0.46, topMid), point(to, centerB - halfB),
                    'Q', point(to + cap * 0.72, centerB - halfB),
                    point(to + cap, centerB),
                    'Q', point(to + cap * 0.72, centerB + halfB),
                    point(to, centerB + halfB),
                    'Q', point(from + span * 0.5, bottomMid),
                    point(from, centerA + halfA),
                    'Q', point(from - cap * 0.72, centerA + halfA),
                    point(from - cap, centerA),
                    'Q', point(from - cap * 0.72, centerA - halfA),
                    point(from, centerA - halfA),
                    'Z',
                ].join(' ')
            }
            const base = createSVGElement('path')
            base.setAttribute('d', swash(
                -overhang, length + overhang, 0, 0.5, 0.16, 0,
            ))
            g.append(base)
            // 中间再压一条更窄的随手笔触，叠出荧光笔来回涂过的深浅
            const streak = createSVGElement('path')
            streak.setAttribute('fill-opacity', '0.45')
            streak.setAttribute('d', swash(
                length * 0.14 - overhang,
                length * 0.86 + overhang,
                thickness * 0.16,
                0.34,
                0.1,
                20,
            ))
            g.append(streak)
        }
        return g
    }
    static outline(rects, options = {}) {
        const { color = 'red', width: strokeWidth = 3, radius = 3 } = options
        const g = createSVGElement('g')
        g.setAttribute('fill', 'none')
        g.setAttribute('stroke', color)
        g.setAttribute('stroke-width', strokeWidth)
        for (const { left, top, height, width } of rects) {
            const el = createSVGElement('rect')
            el.setAttribute('x', left)
            el.setAttribute('y', top)
            el.setAttribute('height', height)
            el.setAttribute('width', width)
            el.setAttribute('rx', radius)
            g.append(el)
        }
        return g
    }
    // make an exact copy of an image in the overlay
    // one can then apply filters to the entire element, without affecting them;
    // it's a bit silly and probably better to just invert images twice
    // (though the color will be off in that case if you do heu-rotate)
    static copyImage([rect], options = {}) {
        const { src } = options
        const image = createSVGElement('image')
        const { left, top, height, width } = rect
        image.setAttribute('href', src)
        image.setAttribute('x', left)
        image.setAttribute('y', top)
        image.setAttribute('height', height)
        image.setAttribute('width', width)
        return image
    }
}
