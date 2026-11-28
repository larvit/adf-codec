import assert from 'node:assert/strict'
import test from 'node:test'

import type { AdfDocument, AdfNode } from './document.ts'
import type { ConvertErrorCode, Result } from '../result.ts'
import type { JsonValue } from '../json-value.ts'
import { adfToHtml, adfToLosslessMarkdown, adfToPortableMarkdown } from '../index.ts'
import { largestNesting } from '../nesting.ts'
import { readAdfDocument } from './document-reading.ts'
import { writableContent, writeAdf } from './document-writing.ts'

function refused(result: Result<unknown>, errorCode: ConvertErrorCode, ...facts: string[]): void {
	assert.equal(result.ok ? 'accepted' : result.error.code, errorCode)
	const message = result.ok ? '' : result.error.message
	for (const fact of facts) assert.ok(message.includes(fact), `${JSON.stringify(message)} names ${fact}`)
}

function written(value: unknown): Result<unknown> {
	const read = readAdfDocument(value)
	return read.ok ? writableContent(read.value) : read
}

function readable(value: unknown): boolean {
	return readAdfDocument(value).ok
}

function nested(levels: number): JsonValue {
	let value: JsonValue = 1
	for (let level = 0; level < levels; level += 1) value = [value]
	return value
}

function inPanels(node: AdfNode, levels: number): AdfNode {
	let held = node
	for (let level = 0; level < levels; level += 1) held = { content: [held], type: 'panel' }
	return held
}

function withAttribute(value: JsonValue): unknown {
	return { content: [{ attrs: { a: value }, type: 'paragraph' }], type: 'doc', version: 1 }
}

test('accepts an editor-normal document', () => {
	assert.equal(readable({ content: [{ content: [{ text: 'x', type: 'text' }], type: 'paragraph' }], type: 'doc', version: 1 }), true)
	assert.equal(readable({ type: 'doc', version: 1 }), true)
	assert.equal(written({ content: [{ content: [{ text: 'x', type: 'text' }], type: 'paragraph' }], type: 'doc', version: 1 }).ok, true)
})

test('names the check anything that is not a doc node failed', () => {
	assert.equal(readable(null), false)
	refused(written(null), 'not-an-adf-document', 'an object', 'found null')
	refused(written(undefined), 'not-an-adf-document', 'an object', 'found undefined')
	refused(written([]), 'not-an-adf-document', 'an object', 'found an array')
	refused(written('doc'), 'not-an-adf-document', 'an object', 'found "doc"')
	refused(written('x'.repeat(200000)), 'not-an-adf-document', 'an object', `found "${'x'.repeat(40)}…"`)
	refused(written(function named(first: number, second: number) { return first + second }), 'not-an-adf-document', 'an object', 'found a function')
	refused(written({ fields: { description: { type: 'doc', version: 1 } } }), 'not-an-adf-document', 'content, type and version', 'the key fields')
	refused(written({ extra: 1, type: 'doc', version: 1 }), 'not-an-adf-document', 'content, type and version', 'the key extra')
	refused(written({ version: 1 }), 'not-an-adf-document', 'type "doc"', 'no type field')
	refused(written({ type: 'document', version: 1 }), 'not-an-adf-document', 'type "doc"', 'found "document"')
	refused(written({ type: 'paragraph', version: 1 }), 'not-an-adf-document', 'type "doc"', 'found "paragraph"')
	refused(written({ type: 1, version: 1 }), 'not-an-adf-document', 'type "doc"', 'found 1')
	refused(written({ type: 'doc' }), 'not-an-adf-document', 'version number', 'no version field')
	refused(written({ type: 'doc', version: '1' }), 'not-an-adf-document', 'version number', 'found "1"')
	refused(written({ type: 'doc', version: Number.NaN }), 'not-an-adf-document', 'version number', 'found NaN')
})

test('rejects a node whose shape ProseMirror JSON cannot hold', () => {
	refused(written({ content: {}, type: 'doc', version: 1 }), 'not-an-adf-document', 'content is an array', 'found an object')
	assert.equal(readable({ content: [{ type: 1 }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ text: 1, type: 'text' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ node: 'x', type: 'paragraph' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ content: {}, type: 'paragraph' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ marks: [{ type: 1 }], text: 'x', type: 'text' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ attrs: { a: Number.POSITIVE_INFINITY }, type: 'paragraph' }], type: 'doc', version: 1 }), false)
	assert.equal(readable({ content: [{ attrs: [], type: 'paragraph' }], type: 'doc', version: 1 }), false)
})

test('names the attribute nesting past the levels the parser reads one at, and still calls the value a document', () => {
	const deeper = (key: string, type: string): string[] => [`the ${key} attribute of ${type}`, `${largestNesting} levels`]
	assert.equal(written(withAttribute(nested(largestNesting))).ok, true)
	refused(written(withAttribute(nested(largestNesting + 1))), 'unsupported-nesting-depth', ...deeper('a', 'paragraph'))
	assert.equal(readable(withAttribute(nested(largestNesting + 1))), true)
	const marked = (levels: number): unknown => ({ content: [{ marks: [{ attrs: { a: nested(levels) }, type: 'link' }], text: 'x', type: 'text' }], type: 'doc', version: 1 })
	assert.equal(written(marked(largestNesting)).ok, true)
	refused(written(marked(largestNesting + 1)), 'unsupported-nesting-depth', ...deeper('a', 'link'))
	assert.equal(readable(marked(largestNesting + 1)), true)
})

test("reads a node's siblings as a walk rather than as one call's arguments", () => {
	const wide = { content: [{ content: Array.from({ length: 200000 }, () => ({ type: 'rule' })), type: 'blockquote' }], type: 'doc', version: 1 }
	assert.equal(readable(wide), true)
	assert.equal(written(wide).ok, true)
})

test('refuses an object holding itself, and accepts one shared', () => {
	const holdsItself = ['a tree', 'holds itself']
	const paragraph: { content: unknown[]; type: string } = { content: [], type: 'paragraph' }
	paragraph.content.push(paragraph)
	refused(readAdfDocument({ content: [paragraph], type: 'doc', version: 1 }), 'not-an-adf-document', ...holdsItself)
	const document: { content: unknown[]; type: string; version: number } = { content: [], type: 'doc', version: 1 }
	document.content.push(document)
	refused(readAdfDocument(document), 'not-an-adf-document', ...holdsItself)
	const attrs: Record<string, unknown> = {}
	attrs['a'] = [attrs]
	refused(readAdfDocument({ content: [{ attrs, type: 'paragraph' }], type: 'doc', version: 1 }), 'not-an-adf-document', ...holdsItself)
	refused(readAdfDocument({ content: [{ marks: [{ attrs, type: 'link' }], text: 'x', type: 'text' }], type: 'doc', version: 1 }), 'not-an-adf-document', ...holdsItself)
	assert.equal(readable({ content: [{ attrs, type: 'paragraph' }], type: 'doc', version: 1 }), false)
	const bold = { type: 'strong' }
	const text = { marks: [bold], text: 'x', type: 'text' }
	const shared = { content: [text, text], type: 'paragraph' }
	const values = { b: 1 }
	assert.equal(written({ content: [shared, shared, { attrs: { a: [values, values] }, type: 'paragraph' }], type: 'doc', version: 1 }).ok, true)
})

test('opens every writer with the same checks: a document, version 1, and no more text than the longest output holds', () => {
	const checked = (document: AdfDocument): string => {
		const result = writableContent(document)
		return result.ok ? JSON.stringify(result.value) ?? 'no content key' : result.error.code
	}
	assert.equal(checked({ type: 'doc', version: 2 }), 'unsupported-document-version')
	assert.equal(checked({ type: 'doc', version: 1 }), 'no content key')
	assert.equal(checked({ content: [{ type: 'rule' }], type: 'doc', version: 1 }), '[{"type":"rule"}]')
	const long = 'a'.repeat(2 ** 28)
	const text = { content: [{ text: long, type: 'text' }, { text: long, type: 'text' }, { text: long, type: 'text' }], type: 'paragraph' }
	assert.equal(checked({ content: [text], type: 'doc', version: 1 }), 'unsupported-node-shape')
})

const shapeWriters = [adfToHtml, adfToLosslessMarkdown, adfToPortableMarkdown]
const linkedCard = { attrs: { url: 'https://example.com/roadmap' }, marks: [{ attrs: { href: 'https://example.com/' }, type: 'link' }], type: 'inlineCard' }
const linkedCardParagraph = { content: [{ text: 'See ', type: 'text' }, linkedCard], type: 'paragraph' }
const linkedCardHolders = [
	{ holder: linkedCardParagraph, path: ['content', 0, 'content', 1], where: 'a paragraph' },
	{ holder: { content: [{ content: [linkedCardParagraph], type: 'listItem' }], type: 'bulletList' }, path: ['content', 0, 'content', 0, 'content', 0, 'content', 1], where: 'a list item' },
	{ holder: { content: [linkedCardParagraph], type: 'panel' }, path: ['content', 0, 'content', 0, 'content', 1], where: 'a panel' },
	{ holder: { content: [linkedCard, { text: 'x', type: 'text' }], marks: [{ attrs: { align: 'center' }, type: 'alignment' }], type: 'paragraph' }, path: ['content', 0, 'content', 0], where: 'an aligned paragraph' },
	{ holder: { content: [{ content: [linkedCard], type: 'futureNode' }], type: 'futureBlock' }, path: ['content', 0, 'content', 0, 'content', 0], where: 'a node of an unknown type' },
]

for (const { holder, path, where } of linkedCardHolders) {
	for (const write of shapeWriters) {
		test(`${write.name} refuses an inline card a link marks in ${where}`, () => {
			const result = write({ content: [holder], type: 'doc', version: 1 })
			refused(result, 'unsupported-node-shape', 'inlineCard', 'link')
			assert.deepEqual(!result.ok && result.error.path, path)
		})
	}
}

const schemaRefusals: readonly { facts: string[]; node: AdfNode }[] = [
	{ facts: ['panel', 'no text key'], node: { text: 'x', type: 'panel' } },
	{ facts: ['paragraph', 'no text key'], node: { text: 'x', type: 'paragraph' } },
	{ facts: ['media', 'no content'], node: { content: [{ type: 'paragraph' }], type: 'media' } },
	{ facts: ['rule', 'no content'], node: { content: [{ type: 'paragraph' }], type: 'rule' } },
	{ facts: ['status', 'neither content nor text', 'holds content'], node: { content: [{ text: 'x', type: 'text' }], type: 'status' } },
	{ facts: ['status', 'neither content nor text', 'holds text'], node: { text: 'x', type: 'status' } },
	{ facts: ['hardBreak', 'neither content nor text', 'holds text'], node: { text: 'x', type: 'hardBreak' } },
]

const schemaRefusalHolders: readonly { hold: (node: AdfNode) => AdfNode[]; path: (number | string)[]; where: string }[] = [
	{ hold: (node) => [node], path: ['content', 0], where: 'at the top' },
	{ hold: (node) => [{ content: [node], type: 'paragraph' }], path: ['content', 0, 'content', 0], where: 'in a known node' },
	{ hold: (node) => [{ content: [node], type: 'futureBlock' }], path: ['content', 0, 'content', 0], where: 'in a carried node' },
]

for (const { facts, node } of schemaRefusals) {
	for (const { hold, path, where } of schemaRefusalHolders) {
		for (const write of shapeWriters) {
			test(`${write.name} refuses what Atlassian's schema forbids ${where}: ${facts.join(', ')}`, () => {
				const result = write({ content: hold(node), type: 'doc', version: 1 })
				refused(result, 'unsupported-node-shape', ...facts)
				assert.deepEqual(result.ok ? 'written' : result.error.path, path)
			})
		}
	}
}

const carriedShapes: readonly AdfNode[] = [
	{ content: [], type: 'rule' },
	{ content: [{ text: 'x', type: 'text' }], text: 'y', type: 'futureBlock' },
	{ content: [{ content: [{ type: 'paragraph' }], type: 'text' }], type: 'paragraph' },
]

for (const node of carriedShapes) {
	for (const write of shapeWriters) {
		test(`${write.name} writes what the schema refusals leave to the carry: ${JSON.stringify(node)}`, () => {
			assert.equal(write({ content: [node], type: 'doc', version: 1 }).ok, true)
		})
	}
}

test('names the first link-marked card in document order', () => {
	const card = (url: string): AdfNode => ({ attrs: { url }, marks: [{ attrs: { href: 'https://example.com/' }, type: 'link' }], type: 'inlineCard' })
	const content = [{ content: [card('https://a.example/'), card('https://b.example/')], type: 'paragraph' }, { content: [card('https://c.example/')], type: 'paragraph' }]
	const result = writableContent({ content, type: 'doc', version: 1 })
	assert.deepEqual(!result.ok && result.error.path, ['content', 0, 'content', 0])
})

for (const write of shapeWriters) {
	test(`${write.name} writes a card holding no link mark, and a node type it does not know holding one`, () => {
		const comment = { attrs: { annotationType: 'inlineComment', id: 'c1' }, type: 'annotation' }
		const link = { attrs: { href: 'https://example.com/' }, type: 'link' }
		const marked = { content: [{ attrs: { url: 'https://example.com/roadmap' }, marks: [comment], type: 'inlineCard' }, { marks: [link], type: 'futureInline' }], type: 'paragraph' }
		assert.equal(write({ content: [marked], type: 'doc', version: 1 }).ok, true)
	})
}

test('names a link-marked card at any depth by its path alone, with no step quadratic in the depth', () => {
	const depth = 100_000
	const card = { attrs: { url: 'https://example.com/' }, marks: [{ attrs: { href: 'https://example.com/' }, type: 'link' }], type: 'inlineCard' }
	const result = writableContent({ content: [inPanels(card, depth)], type: 'doc', version: 1 })
	assert.equal(!result.ok && result.error.path.length, 2 * (depth + 1))
	assert.deepEqual(!result.ok && result.error.path.slice(0, 4), ['content', 0, 'content', 0])
})

const writers = [adfToHtml, adfToLosslessMarkdown, adfToPortableMarkdown]

const hostile: [string, AdfDocument][] = [
	['a getter', { get content() { return [] }, type: 'doc', version: 1 }],
	['a throwing Proxy', { content: [new Proxy({ type: 'rule' }, { ownKeys: () => { throw new Error('trap') } })], type: 'doc', version: 1 }],
]

for (const write of writers) {
	for (const [name, document] of hostile) {
		test(`${write.name} refuses a document holding ${name}`, () => {
			const result = write(document)
			assert.ok(!result.ok)
			assert.equal(result.error.code, 'not-an-adf-document')
		})
	}
}

test('writeAdf hands the write the plain copy and its content, and refuses before the write what the copy or the checks refuse', () => {
	const written = (document: unknown): string => {
		const result = writeAdf(document, (read, content) => ({ ok: true, value: `${JSON.stringify(read)} ${JSON.stringify(content)}` }))
		return result.ok ? result.value : `${result.error.code} at /${result.error.path.join('/')}`
	}
	assert.equal(written({ content: [{ type: 'rule' }], type: 'doc', version: 1 }), '{"content":[{"type":"rule"}],"type":"doc","version":1} [{"type":"rule"}]')
	assert.equal(written({ type: 'doc', version: 1 }), '{"type":"doc","version":1} undefined')
	assert.equal(written({ type: 'page', version: 1 }), 'not-an-adf-document at /')
	assert.equal(written({ content: [], type: 'doc', version: 2 }), 'unsupported-document-version at /')
})
