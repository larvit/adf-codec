import assert from 'node:assert/strict'
import test from 'node:test'

import type { JsonValue } from './json-value.ts'
import { canonicalJsonPieces, sameCanonicalJson, serializeCanonicalJson, spellsCanonicalJson } from './canonical-json.ts'
import { longestOutput } from './length-bound.ts'
import { valueOf } from './conformance/property-harness.ts'

test('sorts object keys recursively', () => {
	const value = { b: 1, a: { d: 2, c: 3 } }
	assert.equal(valueOf(serializeCanonicalJson(value, 'compact')), '{"a":{"c":3,"d":2},"b":1}')
})

test('spells two-space indentation the way the corpus holds it', () => {
	const value = { content: [{ text: 'x', type: 'text' }], type: 'doc', version: 1 }
	assert.equal(
		valueOf(serializeCanonicalJson(value, 'two-space')),
		[
			'{',
			'  "content": [',
			'    {',
			'      "text": "x",',
			'      "type": "text"',
			'    }',
			'  ],',
			'  "type": "doc",',
			'  "version": 1',
			'}',
		].join('\n'),
	)
})

test('indents five levels and spells a value nested deeper compact on its line', () => {
	const value = { a: { b: { c: { d: { e: { f: { g: 1 }, h: [1, 2] }, i: [] } } } } }
	assert.equal(
		valueOf(serializeCanonicalJson(value, 'five-level')),
		[
			'{',
			'  "a": {',
			'    "b": {',
			'      "c": {',
			'        "d": {',
			'          "e": {"f":{"g":1},"h":[1,2]},',
			'          "i": []',
			'        }',
			'      }',
			'    }',
			'  }',
			'}',
		].join('\n'),
	)
})

test('spells five-level indentation in a length linear in the compact spelling', () => {
	const levels = 200000
	const array = nested(levels, (inner) => [inner])
	const added = '\n'.length * 10 + 2 * (1 + 2 + 3 + 4 + 5) + 2 * (4 + 3 + 2 + 1)
	assert.equal(valueOf(serializeCanonicalJson(array, 'five-level')).length, valueOf(serializeCanonicalJson(array, 'compact')).length + added)
})

test('keeps empty objects and arrays on one line in both spellings', () => {
	assert.equal(valueOf(serializeCanonicalJson({ a: {}, b: [] }, 'two-space')), '{\n  "a": {},\n  "b": []\n}')
	assert.equal(valueOf(serializeCanonicalJson({ a: {}, b: [] }, 'compact')), '{"a":{},"b":[]}')
})

test('leaves non-ASCII raw', () => {
	assert.equal(valueOf(serializeCanonicalJson({ text: '🎉 räksmörgås' }, 'compact')), '{"text":"🎉 räksmörgås"}')
})

test('spells scalars in canonical JSON', () => {
	assert.equal(valueOf(serializeCanonicalJson([null, true, false, 0, -1.5, 'a"b'], 'compact')), '[null,true,false,0,-1.5,"a\\"b"]')
})

test('spells a value nesting far past the levels a recursive walk survives', () => {
	const levels = 200000
	const array = nested(levels, (inner) => [inner])
	const object = nested(levels, (inner) => ({ a: inner }))
	assert.equal(valueOf(serializeCanonicalJson(array, 'compact')), `${'['.repeat(levels)}1${']'.repeat(levels)}`)
	assert.equal(valueOf(serializeCanonicalJson(object, 'compact')), `${'{"a":'.repeat(levels)}1${'}'.repeat(levels)}`)
})

test('holds a text to the canonical spelling, whole', () => {
	const value = { a: [1, 2] }
	assert.ok(spellsCanonicalJson(value, 'compact', '{"a":[1,2]}'))
	assert.ok(spellsCanonicalJson(value, 'two-space', valueOf(serializeCanonicalJson(value, 'two-space'))))
	assert.ok(!spellsCanonicalJson(value, 'compact', '{"a":[1,2]} '))
	assert.ok(!spellsCanonicalJson(value, 'compact', '{"a":[1,2]'))
	assert.ok(!spellsCanonicalJson(value, 'two-space', '{"a":[1,2]}'))
	const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } }
	assert.ok(spellsCanonicalJson(deep, 'five-level', valueOf(serializeCanonicalJson(deep, 'five-level'))))
	assert.ok(!spellsCanonicalJson(deep, 'five-level', valueOf(serializeCanonicalJson(deep, 'two-space'))))
	assert.ok(!spellsCanonicalJson(1e21, 'compact', '1e21'))
})

test('holds a text to the canonical spelling with each piece respelled', () => {
	const upper = (piece: string): string => piece.toUpperCase()
	assert.ok(spellsCanonicalJson({ a: 'b' }, 'compact', '{"A":"B"}', upper))
	assert.ok(!spellsCanonicalJson({ a: 'b' }, 'compact', '{"a":"b"}', upper))
})

function lengthAndLast(value: JsonValue): { last: string | undefined; length: number } {
	let last: string | undefined
	let length = 0
	for (const piece of canonicalJsonPieces(value, 'compact')) {
		last = piece
		length += piece.length
	}
	return { last, length }
}

test('yields unspelled a string that passes the bound only with its quotes counted', () => {
	const { last, length } = lengthAndLast('a'.repeat(longestOutput - 1))
	assert.equal(last, '""')
	assert.ok(length > longestOutput)
})

test('yields the second of two strings that together pass the bound unspelled', () => {
	const long = 'a'.repeat(2 ** 28)
	const { last, length } = lengthAndLast({ first: long, second: long })
	assert.equal(last, '""')
	assert.ok(length > longestOutput)
})

test('yields a key unspelled where it and the string before it together pass the bound', () => {
	const { last, length } = lengthAndLast({ a: 'a'.repeat(2 ** 28), ['b'.repeat(2 ** 28 - 10)]: 0 })
	assert.equal(last, '""')
	assert.ok(length > longestOutput)
})

test('spells a string whose spelling is exactly as long as the bound', () => {
	const { last, length } = lengthAndLast('a'.repeat(longestOutput - 2))
	assert.equal(last, '"')
	assert.equal(length, longestOutput)
})

test('counts what is spelled before a string, so one that would pass the bound by a character is not spelled', () => {
	const { last } = lengthAndLast(['a'.repeat(longestOutput - 2)])
	assert.equal(last, '""')
})

test('spells a key of 2^28 characters', () => {
	assert.equal(lengthAndLast({ ['a'.repeat(2 ** 28)]: 1 }).length, 2 ** 28 + 6)
})

// In each text, the last code unit of the first slice (2^20 characters) is a surrogate or sits just before a pair.
const sliceLength = 2 ** 20
const cutsAt = 'a'.repeat(sliceLength - 1)
const surrogateCuts: Record<string, string> = {
	'a pair standing across the cut': `a${'\u{1F600}'.repeat(sliceLength)}`,
	'a lone high surrogate at the cut': `${cutsAt}\ud83db`,
	'a lone high surrogate at the cut, then a pair': `${cutsAt}\ud83d\ud83d\ude00b`,
	'a lone low surrogate at the cut': `${cutsAt}\ude00b`,
	'the lowest pair at the cut': `${cutsAt}\u{10000}b`,
	'the highest pair at the cut': `${cutsAt}\u{10FFFF}b`,
	'a private-use character before a pair at the cut': `${cutsAt}\ue000\u{1F600}`,
}
for (const [name, text] of Object.entries(surrogateCuts)) {
	test(`spells a string longer than a slice as JSON.stringify spells it, with ${name}`, () => {
		assert.equal(valueOf(serializeCanonicalJson(text, 'compact')), JSON.stringify(text))
	})
}

test('refuses a string past the bound as output too long, without a throw', () => {
	const spelled = serializeCanonicalJson('a'.repeat(longestOutput - 1), 'compact')
	assert.equal(!spelled.ok && spelled.error.code, 'unsupported-node-shape')
})

test('finds two values the same where their canonical JSON is, whatever order their keys take', () => {
	assert.ok(sameCanonicalJson({ a: [1, { b: 'x', c: null }], d: -0 }, { d: -0, a: [1, { c: null, b: 'x' }] }))
	assert.ok(sameCanonicalJson([], []))
})

test('finds two values different where one spells on past the other, or a piece differs', () => {
	assert.ok(!sameCanonicalJson([1], [1, 2]))
	assert.ok(!sameCanonicalJson([1, 2], [1]))
	assert.ok(!sameCanonicalJson({ a: 0 }, { a: -0 }))
	assert.ok(!sameCanonicalJson('1', 1))
	assert.ok(!sameCanonicalJson({ a: '' }, { a: [] }))
})

test('compares values whose JSON passes the bound, without building it', () => {
	const long = 'a'.repeat(longestOutput - 1)
	assert.ok(sameCanonicalJson([long], [long]))
	assert.ok(!sameCanonicalJson([long], [long, 1]))
	assert.ok(!sameCanonicalJson([long, 1], [long, 2]))
})

test('finds that a text of exactly the bound spells a string', () => {
	const text = 'a'.repeat(longestOutput - 2)
	assert.ok(spellsCanonicalJson(text, 'compact', `"${text}"`))
})

test('finds that no text spells a string past the bound, whatever its pieces are respelled to', () => {
	assert.ok(!spellsCanonicalJson('a'.repeat(longestOutput - 1), 'compact', '', () => ''))
})

test('finds that no text spells a string past the bound', () => {
	assert.ok(!spellsCanonicalJson('a'.repeat(longestOutput - 1), 'compact', ''))
})

function nested(levels: number, wrap: (inner: JsonValue) => JsonValue): JsonValue {
	let value: JsonValue = 1
	for (let level = 0; level < levels; level += 1) value = wrap(value)
	return value
}
