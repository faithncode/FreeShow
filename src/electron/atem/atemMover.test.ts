// @ts-nocheck
import assert from "node:assert"
import { describe, test } from "vitest"
import { AtemMover } from "./atemMover"

// the same tests as for the separate program
const config = { cameras: { 1: 1, 3: 3, 4: 4 }, boxes: [2, 3], turnOff: [1, 4], seconds: 0.2 }
const box = (x) => ({ enabled: x === 3, source: 8, size: 500, x, y: 0, cropped: false, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 })
const layout = (camera, left, x, size = 600) => ({ active: true, camera: { camera, left, top: 100, width: 460, height: 490 }, atem: { size, x, y: 0, cropped: true, cropTop: 0, cropBottom: 0, cropLeft: 12000, cropRight: 7000 } })
function fake() {
    const boxes = [0, 1, 2, 3].map(box),
        log = []
    const cuts = []
    return {
        boxes,
        log,
        cuts,
        program: 6000,
        getProgram() {
            return this.program
        },
        async setProgram(input) {
            // what is in the picture at the moment of the cut
            cuts.push([input, boxes.filter((b) => b.enabled).map((b) => [b.source, b.size, b.x, b.cropped])])
            this.program = input
        },
        getBoxes: () => boxes,
        setBox: async (i, p) => {
            log.push([i, { ...p }])
            Object.assign(boxes[i], p)
        }
    }
}
// the time only goes on while waiting
let clock = 0
const now = () => clock
const tickBy = (ms) => {
    clock += ms
    return new Promise((r) => setImmediate(r))
}
const make = () => {
    const atem = fake()
    return { atem, mover: new AtemMover(atem, config, { now, wait: tickBy }) }
}

test("a camera comes in, and the other boxes are off", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    assert.deepEqual(
        atem.boxes.map((b) => b.enabled),
        [false, false, true, false]
    )
    assert.equal(atem.boxes[2].x, 1200)
    assert.equal(atem.boxes[2].source, 1)
})
test("the same camera glides in small steps", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    atem.log.length = 0
    await mover.show(layout(1, 1040, 0, 1000))
    const xs = atem.log.map(([i, p]) => (assert.equal(i, 2), p.x))
    assert.ok(xs.length >= 5 && xs.every((x, i) => !i || x <= xs[i - 1]))
    assert.equal(atem.boxes[2].size, 1000)
})
test("another camera uses the other box, and the old one leaves and turns off", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    await mover.show(layout(4, 40, -1200))
    assert.deepEqual(
        atem.boxes.map((b) => b.enabled),
        [false, true, false, false]
    )
    assert.deepEqual([atem.boxes[1].source, atem.boxes[1].x], [4, -1200])
})
test("no camera hides the box", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    await mover.show({ active: true, camera: null, atem: null })
    assert.ok(atem.boxes.every((b) => !b.enabled))
})
test("fast clicking ends at the last layout with one camera", async () => {
    const { atem, mover } = make()
    await Promise.all(
        [layout(1, 1420, 1200), layout(4, 40, -1200), layout(3, 1420, 1100), layout(1, 1420, 1200), layout(4, 40, -1250)].map(async (l, i) => {
            for (let n = 0; n < i * 2; n++) await new Promise((r) => setImmediate(r))
            return mover.show(l)
        })
    )
    const on = atem.boxes.filter((b) => b.enabled)
    assert.equal(on.length, 1)
    assert.deepEqual([on[0].source, on[0].x], [4, -1250])
})
test("turning the animations off puts every box back", async () => {
    const { atem, mover } = make()
    const before = JSON.stringify(atem.boxes)
    await mover.show(layout(1, 1420, 1200))
    await mover.show({ active: false, camera: null, atem: null })
    assert.equal(JSON.stringify(atem.boxes), before)
})
test("nothing is sent when the animations were never on, or nothing changed", async () => {
    const { atem, mover } = make()
    await mover.show({ active: false, camera: null, atem: null })
    assert.equal(atem.log.length, 0)
    await mover.show(layout(1, 1420, 1200))
    const count = atem.log.length
    await mover.show(layout(1, 1420, 1200))
    assert.equal(atem.log.length, count)
})

const OFF = { active: false, camera: null, atem: null }
const tick = (n) => (n ? new Promise((r) => setImmediate(r)).then(() => tick(n - 1)) : null)
function memory() {
    let kept = null
    return { load: () => kept, save: (b) => (kept = JSON.parse(JSON.stringify(b))), clear: () => (kept = null) }
}

test("turning off at any moment of a camera change puts every box back", async () => {
    for (let n = 0; n < 40; n++) {
        const { atem, mover } = make()
        const before = JSON.stringify(atem.boxes)
        await mover.show(layout(1, 1420, 1200))
        mover.show(layout(4, 40, -1200))
        await tick(n)
        await mover.show(OFF)
        assert.equal(JSON.stringify(atem.boxes), before, `after ${n}`)
    }
})
test("a new layout at any moment ends with one camera, also when the ATEM is slow", async () => {
    for (let n = 0; n < 60; n++) {
        const atem = fake(),
            set = atem.setBox
        atem.setBox = async (i, p) => {
            await tick(3)
            return set(i, p)
        }
        const mover = new AtemMover(atem, config, { now, wait: tickBy })
        mover.show(layout(1, 1420, 1200))
        await tick(n)
        await mover.show(n % 2 ? layout(1, 1040, 0, 1000) : layout(4, 40, -1200))
        const on = atem.boxes.filter((b) => b.enabled)
        assert.equal(on.length, 1, `after ${n}`)
        assert.deepEqual([on[0].source, on[0].x], n % 2 ? [1, 0] : [4, -1200], `after ${n}`)
    }
})
test("a lost connection is tried again until the right picture is there", async () => {
    for (const next of [layout(1, 1040, 0, 1000), layout(4, 40, -1200), OFF]) {
        const { atem, mover } = make(),
            set = atem.setBox,
            before = JSON.stringify(atem.boxes)
        await mover.show(layout(1, 1420, 1200))
        let count = 0
        atem.setBox = async (i, p) => {
            if (++count > 3 && count < 9) throw new Error("away")
            return set(i, p)
        }
        await mover.show(next)
        if (next === OFF) assert.equal(JSON.stringify(atem.boxes), before)
        else {
            const on = atem.boxes.filter((b) => b.enabled)
            assert.equal(on.length, 1)
            assert.equal(on[0].x, next.atem.x)
        }
    }
})
test("after a reconnect everything is sent again", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    atem.boxes.forEach((b) => Object.assign(b, { enabled: true, x: 5 }))
    await mover.reconnected()
    assert.deepEqual(
        atem.boxes.map((b) => b.enabled),
        [false, false, true, false]
    )
    assert.equal(atem.boxes[2].x, 1200)
})
test("after a crash the first boxes are put back, not the camera boxes", async () => {
    const atem = fake(),
        store = memory(),
        before = JSON.stringify(atem.boxes),
        options = { store, now, wait: tickBy }
    await new AtemMover(atem, config, options).show(layout(1, 1420, 1200))
    const again = new AtemMover(atem, config, options)
    await again.show(layout(4, 40, -1200))
    await again.show(OFF)
    assert.equal(JSON.stringify(atem.boxes), before)
    assert.equal(store.load(), null)
})
test("after a crash, starting with the animations off puts the boxes back", async () => {
    const atem = fake(),
        store = memory(),
        before = JSON.stringify(atem.boxes),
        options = { store, now, wait: tickBy }
    await new AtemMover(atem, config, options).show(layout(1, 1420, 1200))
    await new AtemMover(atem, config, options).reconnected()
    assert.equal(JSON.stringify(atem.boxes), before)
})
test("from beside the slide to only the camera and back", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    const whole = { active: true, camera: { camera: 1, left: 0, top: 0, width: 1920, height: 1080 }, atem: { size: 1000, x: 0, y: 0, cropped: false, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 } }
    atem.log.length = 0
    await mover.show(whole)
    const on = atem.boxes.filter((b) => b.enabled)
    assert.equal(on.length, 1)
    assert.deepEqual([on[0].size, on[0].x, on[0].cropLeft, on[0].cropRight], [1000, 0, 0, 0])
    const sizes = atem.log.map(([, p]) => p.size)
    assert.ok(sizes.length > 4 && sizes.every((s, i) => !i || s >= sizes[i - 1]))
    await mover.show({ ...whole, camera: { ...whole.camera, camera: 4 } })
    assert.deepEqual(
        atem.boxes.filter((b) => b.enabled).map((b) => b.source),
        [4]
    )
})

// "connected" and the first layout come right after each other
test("a layout that comes when the work before it has just ended is not forgotten", async () => {
    const { atem, mover } = make()
    mover.reconnected()
    await mover.show(layout(1, 1420, 1200))
    assert.equal(atem.boxes[2].x, 1200)

    for (let ticks = 0; ticks < 6; ticks++) {
        const first = mover.show(layout(1, 1420, 1200 + ticks))
        await first
        for (let i = 0; i < ticks; i++) await null
        await mover.show(layout(1, 1420, 900 + ticks))
        assert.equal(atem.boxes.find((a) => a.enabled).x, 900 + ticks)
    }
})
test("after a crash the camera stays where it is, and the boxes from before come back later", async () => {
    const atem = fake()
    const before = JSON.stringify(atem.boxes)
    let kept = null
    const options = { store: { load: () => kept, save: (a) => (kept = JSON.parse(JSON.stringify(a))), clear: () => (kept = null) }, now, wait: tickBy }
    await new AtemMover(atem, config, options).show(layout(1, 1420, 1200))
    atem.log.length = 0
    const again = new AtemMover(atem, config, options)
    await again.reconnected(layout(1, 1420, 1200))
    assert.ok(atem.log.every(([, props]) => props.source !== 8))
    assert.equal(atem.boxes.filter((a) => a.enabled).length, 1)
    await again.restore()
    assert.equal(JSON.stringify(atem.boxes), before)
})

const camera = (id) => ({ active: true, camera: { camera: id, left: 0, top: 0, width: 1920, height: 1080 }, atem: { size: 1000, x: 0, y: 0, cropped: false, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 } })
const NONE = { active: true, camera: null, atem: null }
const onlyFull = (id) => [[id, 1000, 0, false]]

test("only the camera: program goes to it when the box fills the picture, and back with the next slide", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    assert.deepEqual(atem.cuts, [])
    await mover.show(camera(1))
    assert.deepEqual(atem.cuts, [[1, onlyFull(1)]])
    await mover.show(layout(1, 1420, 1200))
    assert.deepEqual(atem.cuts[1], [6000, onlyFull(1)])
    assert.equal(atem.cuts.length, 2)
    assert.equal(atem.boxes.find((b) => b.enabled).x, 1200)
})
test("from one camera to another one goes through the SuperSource", async () => {
    const { atem, mover } = make()
    await mover.show(camera(1))
    await mover.show(camera(4))
    assert.deepEqual(atem.cuts, [
        [1, onlyFull(1)],
        [6000, onlyFull(1)],
        [4, onlyFull(4)]
    ])
})
test("a camera on program from before: the first slide starts with it filling the picture", async () => {
    for (const next of [layout(1, 1420, 1200), layout(4, 40, -1200), NONE]) {
        const { atem, mover } = make()
        atem.program = 1
        await mover.show(next)
        assert.deepEqual(atem.cuts, [[6000, onlyFull(1)]])
        assert.equal(atem.boxes.filter((b) => b.enabled).length, next === NONE ? 0 : 1)
    }
})
test("the same shot for the next slide also takes program back from a camera", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    atem.program = 3
    await mover.show(layout(1, 1420, 1200))
    assert.deepEqual(atem.cuts, [[6000, onlyFull(3)]])
    assert.deepEqual(
        atem.boxes.filter((b) => b.enabled).map((b) => [b.source, b.x]),
        [[1, 1200]]
    )
})
test("a camera that stays is left alone by the next slides, also if program has been changed by hand", async () => {
    const { atem, mover } = make()
    await mover.show(camera(1))
    await mover.show(camera(1))
    atem.program = 3
    await mover.show(camera(1))
    assert.equal(atem.cuts.length, 1)
})
test("anything else on program is never changed", async () => {
    const { atem, mover } = make()
    atem.program = 0
    for (const next of [layout(1, 1420, 1200), camera(1), layout(4, 40, -1200), NONE, OFF]) await mover.show(next)
    assert.deepEqual(atem.cuts, [])
})
test("a reconnect does not take program from a camera", async () => {
    const { atem, mover } = make()
    atem.program = 1
    await mover.reconnected(layout(1, 1420, 1200))
    assert.deepEqual(atem.cuts, [])
    await mover.show(layout(1, 1420, 1200))
    assert.deepEqual(atem.cuts, [[6000, onlyFull(1)]])
})
test("a slide clicked while the camera is still growing is not followed by a cut to the camera", async () => {
    for (let ticks = 0; ticks < 40; ticks++) {
        const { atem, mover } = make()
        await mover.show(layout(1, 1420, 1200))
        const first = mover.show(camera(1))
        for (let i = 0; i < ticks; i++) await new Promise((r) => setImmediate(r))
        await mover.show(layout(1, 1420, 1100))
        await first
        assert.equal(atem.program, 6000, `after ${ticks}`)
        assert.equal(atem.boxes.find((b) => b.enabled).x, 1100)
        assert.ok(atem.cuts.every(([, boxes]) => JSON.stringify(boxes) === JSON.stringify(onlyFull(1))))
    }
})
test("a cut that fails is tried again", async () => {
    const { atem, mover } = make()
    atem.program = 1
    const set = atem.setProgram
    let count = 0
    atem.setProgram = async function (input) {
        if (!count++) throw new Error("away")
        return set.call(this, input)
    }
    await mover.show(layout(1, 1420, 1200))
    assert.equal(atem.program, 6000)
    assert.equal(atem.boxes.find((b) => b.enabled).x, 1200)
})

test("a slow ATEM still ends in time", async () => {
    const { atem, mover } = make()
    await mover.show(layout(1, 1420, 1200))
    const set = atem.setBox
    atem.setBox = async (i, p) => {
        clock += 45
        return set(i, p)
    }
    const start = clock
    await mover.show(layout(1, 1040, 0))
    assert.ok(clock - start < 200 + 2 * 46, `${clock - start} ms`)
    assert.equal(atem.boxes[2].x, 0)
})
