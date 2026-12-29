import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { pieces } from '../audio/scores'

test('each four-bar group, including a partial ending, has one rehearsal mark', async () => {
  const marks = JSON.parse(await readFile(new URL('./markings.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(marks).sort(), pieces.map(({ id }) => id).sort())
  for (const { id, beats, meter } of pieces) {
    const groups = marks[id]
    assert.ok(Array.isArray(groups), id)
    assert.equal(groups.length, Math.ceil(beats / (4 * meter)), id)
    for (const [index, mark] of groups.entries()) {
      const location = `${id} at bar ${4 * index + 1}`
      assert.deepEqual(Object.keys(mark).sort(), ['cue', 'dynamic'], location)
      assert.ok(['p', 'mp', 'mf', 'f'].includes(mark.dynamic), location)
      assert.ok(typeof mark.cue === 'string' && mark.cue.trim().length > 0, location)
    }
  }
})
