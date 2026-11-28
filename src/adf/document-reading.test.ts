import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'

import type { ConvertErrorCode, Result } from '../result.ts'
import { readAdfDocument } from './document-reading.ts'

function refused(result: Result<unknown>, errorCode: ConvertErrorCode, ...facts: string[]): void {
	assert.equal(result.ok ? 'accepted' : result.error.code, errorCode)
	const message = result.ok ? '' : result.error.message
	for (const fact of facts) assert.ok(message.includes(fact), `${JSON.stringify(message)} names ${fact}`)
}

function readable(value: unknown): boolean {
	return readAdfDocument(value).ok
}

function refusedNode(content: unknown[]): { message: string; path: unknown } {
	const read = readAdfDocument({ content, type: 'doc', version: 1 })
	assert.equal(read.ok, false)
	if (read.ok) throw new Error('unreachable')
	assert.equal(read.error.code, 'not-an-adf-document')
	return { message: read.error.message, path: read.error.path }
}

test('names the path of the node that is no ADF node, and what is wrong with it', () => {
	const date = refusedNode([{ content: [{ text: 'x', type: 'text' }], type: 'paragraph' }, { content: [{ attrs: { when: new Date(0) }, type: 'panel' }], type: 'paragraph' }])
	assert.deepEqual(date.path, ['content', 1, 'content', 0])
	assert.match(date.message, /when attribute of panel/)
	const topLevel = refusedNode([{ type: 1 }])
	assert.deepEqual(topLevel.path, ['content', 0])
	assert.match(topLevel.message, /type string: found 1/)
	const extra = refusedNode([{ type: 'paragraph' }, { node: 'x', type: 'paragraph' }])
	assert.deepEqual(extra.path, ['content', 1])
	assert.match(extra.message, /key node/)
	assert.match(refusedNode([{ text: 1, type: 'text' }]).message, /text of text is a string: found 1/)
	assert.match(refusedNode([{ content: {}, type: 'paragraph' }]).message, /content of paragraph is an array: found an object/)
	assert.match(refusedNode([{ marks: [{ type: 'em' }, { type: 1 }], text: 'x', type: 'text' }]).message, /mark at index 1 of text/)
	assert.match(refusedNode([{ marks: {}, text: 'x', type: 'text' }]).message, /marks of text is an array: found an object/)
	assert.match(refusedNode([{ attrs: [], type: 'paragraph' }]).message, /attrs of paragraph is an object: found an array/)
	assert.match(refusedNode([{ attrs: new Map(), type: 'paragraph' }]).message, /attrs of paragraph is a plain object/)
	assert.match(refusedNode([5]).message, /node is an object: found 5/)
})

test('names the first unreadable node in document order', () => {
	assert.deepEqual(refusedNode([{ content: [{ type: 1 }], type: 'paragraph' }, { type: 2 }]).path, ['content', 0, 'content', 0])
	assert.deepEqual(refusedNode([{ content: [{ type: 'text' }, { type: 1 }, { type: 2 }], type: 'paragraph' }]).path, ['content', 0, 'content', 1])
})

test('accepts the JSON values an attribute may hold', () => {
	assert.equal(readable({ content: [{ attrs: { a: [1, 'x', null, true, { b: 2 }] }, type: 'paragraph' }], type: 'doc', version: 1 }), true)
	assert.equal(readable({ content: [{ attrs: { a: [() => 1] }, type: 'paragraph' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ attrs: { a: Object.assign(Object.create(null), { b: 1 }) }, type: 'paragraph' }], type: 'doc', version: 1 }), true)
	assert.equal(readable(vm.runInNewContext("({ content: [{ attrs: { a: { b: [1] } }, type: 'paragraph' }], type: 'doc', version: 1 })")), true)
})

class Point { x = 1 }

const unheldValues: [string, unknown][] = [
	['a Date', new Date(0)],
	['a Map', new Map([['b', 1]])],
	['a Set', new Set([1])],
	['a typed array', new Uint8Array([1, 2])],
	['a class instance', new Point()],
	['an array holding a Map', [new Map()]],
	['an object holding a Set', { b: new Set() }],
]

for (const [name, value] of unheldValues) {
	test(`refuses an attribute value that is ${name}`, () => {
		assert.equal(readable({ content: [{ attrs: { a: value }, type: 'paragraph' }], type: 'doc', version: 1 }), false)
	})
}

test('refuses attributes that are an object JSON does not hold, and a mark attribute value that is one', () => {
	assert.equal(readable({ content: [{ attrs: new Map(), type: 'paragraph' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ marks: [{ attrs: { href: new URL('https://x.test') }, type: 'link' }], text: 'x', type: 'text' }], type: 'doc', version: 1 }), false)
})

function documentOf(attrs: unknown): unknown {
	return { content: [{ attrs, type: 'paragraph' }], type: 'doc', version: 1 }
}

test('reads a document once into a copy that shares nothing with the original', () => {
	const original = { content: [{ attrs: { a: [1, { b: 'x' }] }, content: [{ text: 'x', type: 'text' }], type: 'paragraph' }], type: 'doc', version: 1 }
	const result = readAdfDocument(original)
	assert.ok(result.ok)
	assert.deepEqual(result.value, original)
	assert.notEqual(result.value, original)
	original.content[0]?.content.push({ text: 'y', type: 'text' })
	assert.equal(result.value.content?.[0]?.content?.length, 1)
})

test('refuses a value holding an accessor property, whichever object or array holds it', () => {
	const accessor = ['plain data', 'a getter or a setter']
	refused(readAdfDocument({ get content() { return [] }, type: 'doc', version: 1 }), 'not-an-adf-document', ...accessor)
	refused(readAdfDocument({ content: [{ get type() { return 'rule' } }], type: 'doc', version: 1 }), 'not-an-adf-document', ...accessor)
	refused(readAdfDocument(documentOf({ set a(value: number) { void value } })), 'not-an-adf-document', ...accessor)
	refused(readAdfDocument(documentOf({ a: Object.defineProperty([], 0, { enumerable: true, get: () => 1 }) })), 'not-an-adf-document', ...accessor)
})

test('refuses a getter minting a fresh child per access without walking it', () => {
	const endless = (): unknown => ({ get next() { return endless() } })
	refused(readAdfDocument(documentOf(endless())), 'not-an-adf-document', 'plain data', 'a getter or a setter')
})

const unreadable = ['plain data', 'threw']

for (const trap of ['getOwnPropertyDescriptor', 'getPrototypeOf', 'ownKeys']) {
	test(`refuses a Proxy whose ${trap} trap throws, as the document and inside it`, () => {
		const throwing = (target: object): object => new Proxy(target, { [trap]: () => { throw new Error('trap') } })
		refused(readAdfDocument(throwing({ type: 'doc', version: 1 })), 'not-an-adf-document', ...unreadable)
		refused(readAdfDocument(documentOf(throwing({ b: 1 }))), 'not-an-adf-document', ...unreadable)
	})
}

test('refuses a Proxy that throws on an array, and a revoked one, wherever they stand', () => {
	const throwing = (target: unknown[], trap: string): object => new Proxy(target, { [trap]: () => { throw new Error('trap') } })
	refused(readAdfDocument({ content: throwing([1], 'getOwnPropertyDescriptor'), type: 'doc', version: 1 }), 'not-an-adf-document', ...unreadable)
	refused(readAdfDocument({ content: throwing([], 'get'), type: 'doc', version: 1 }), 'not-an-adf-document', ...unreadable)
	const revoked = Proxy.revocable({}, {})
	revoked.revoke()
	refused(readAdfDocument(documentOf(revoked.proxy)), 'not-an-adf-document', ...unreadable)
	const read = readAdfDocument(revoked.proxy)
	refused(read, 'not-an-adf-document', ...unreadable)
	assert.deepEqual(read.ok ? 'accepted' : read.error.path, [])
})

test('copies own enumerable string keys alone, as JSON.stringify does', () => {
	const keyed = Object.defineProperty({ own: 2, [Symbol('symbol')]: 4 }, 'hidden', { enumerable: false, value: 3 })
	const result = readAdfDocument(documentOf(keyed))
	assert.ok(result.ok)
	assert.deepEqual(result.value.content?.[0]?.attrs, { own: 2 })
	assert.equal(readable({ content: [Object.create({ type: 'rule' })], type: 'doc', version: 1 }), false)
	const proxied = new Proxy({ b: 1 }, { getOwnPropertyDescriptor: () => undefined })
	const dropped = readAdfDocument(documentOf(proxied))
	assert.ok(dropped.ok)
	assert.deepEqual(dropped.value.content?.[0]?.attrs, {})
})

test('copies the keys of an object in the order the original holds them', () => {
	const result = readAdfDocument(documentOf({ b: 1, a: 2, c: { z: 1, y: 2 } }))
	assert.ok(result.ok)
	const attrs = result.value.content?.[0]?.attrs
	assert.equal(JSON.stringify(attrs), '{"b":1,"a":2,"c":{"z":1,"y":2}}')
})

test('copies a key named __proto__ as a key, leaving the copy a plain object', () => {
	const result = readAdfDocument(documentOf(JSON.parse('{"__proto__":{"polluted":1}}')))
	assert.ok(result.ok)
	const attrs = result.value.content?.[0]?.attrs
	assert.deepEqual(Object.keys(attrs ?? {}), ['__proto__'])
	assert.equal(Object.getPrototypeOf(attrs), Object.prototype)
	assert.equal(Reflect.get(attrs ?? {}, 'polluted'), undefined)
	assert.deepEqual(Object.getOwnPropertyDescriptor(attrs ?? {}, '__proto__'), { configurable: true, enumerable: true, value: { polluted: 1 }, writable: true })
})

test('reads an array by index, so no iterator runs and a hole is no JSON value', () => {
	const iterated = Object.assign([1, 2], { [Symbol.iterator]: () => { throw new Error('iterated') } })
	const result = readAdfDocument(documentOf({ a: iterated }))
	assert.ok(result.ok)
	assert.deepEqual(result.value.content?.[0]?.attrs, { a: [1, 2] })
	assert.equal(readable(documentOf({ a: [1, , 3] })), false)
})

const claimed = ['at most 10000000 JSON values']
const claiming = (length: unknown): object => new Proxy([], {
	get: (target, key) => (key === 'length' ? length : Reflect.get(target, key)),
	getOwnPropertyDescriptor: () => { throw new Error('trap') },
})

test('refuses an array claiming more elements than the values left, before it reads any', () => {
	refused(readAdfDocument({ content: claiming(2 ** 32 - 1), type: 'doc', version: 1 }), 'unsupported-node-shape', ...claimed)
	refused(readAdfDocument({ content: new Array(10_000_000 - 1), type: 'doc', version: 1 }), 'unsupported-node-shape', ...claimed)
})

test('reads an array of the most values the document may hold, and refuses one value more', () => {
	refused(readAdfDocument({ content: claiming(10_000_000 - 4), type: 'doc', version: 1 }), 'not-an-adf-document', ...unreadable)
	refused(readAdfDocument({ content: claiming(10_000_000 - 3), type: 'doc', version: 1 }), 'unsupported-node-shape', ...claimed)
})

test('refuses an array whose length is no count', () => {
	const badLength = ['plain data', "an array's length is not a count"]
	refused(readAdfDocument({ content: claiming('many'), type: 'doc', version: 1 }), 'not-an-adf-document', ...badLength)
	refused(readAdfDocument({ content: claiming(-1), type: 'doc', version: 1 }), 'not-an-adf-document', ...badLength)
	refused(readAdfDocument({ content: claiming(1.5), type: 'doc', version: 1 }), 'not-an-adf-document', ...badLength)
})
