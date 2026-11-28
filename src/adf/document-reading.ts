import type { AdfAttributes, AdfDocument, AdfMark, AdfNode } from './document.ts'
import { failure, faulted, success, type ConvertErrorPath, type ConvertFault, type Result } from '../result.ts'
import { firstRefusal } from './first-refusal.ts'
import { isJsonValue } from '../json-value.ts'
import { plainCopy } from './plain-copy.ts'
import { withinEngineLimits } from '../length-bound.ts'

const documentKeys = ['content', 'type', 'version']
const markKeys = ['attrs', 'type']
const nodeKeys = ['attrs', 'content', 'marks', 'text', 'type']

// Reads a document nested past 500 levels too: the converters refuse that depth, as they do a block's or a mark's.
export function readAdfDocument(value: unknown): Result<AdfDocument> {
	return withinEngineLimits(() => {
		const copy = plainCopy(value)
		if (copy.fault !== undefined) return faulted(copy.fault, [])
		return shapedDocument(copy.value)
	})
}

function shapedDocument(value: unknown): Result<AdfDocument> {
	if (!isRecord(value)) return notADocument(`an ADF document is an object: found ${describe(value)}`)
	const extra = extraKey(value, documentKeys)
	if (extra !== undefined) return notADocument(`an ADF document holds content, type and version alone: found the key ${extra}`)
	if (!('type' in value)) return notADocument('an ADF document holds type "doc": found no type field')
	const type: unknown = value['type']
	if (type !== 'doc') return notADocument(`an ADF document holds type "doc": found ${describe(type)}`)
	if (!('version' in value)) return notADocument('an ADF document holds a version number: found no version field')
	const version: unknown = value['version']
	if (typeof version !== 'number' || !Number.isFinite(version)) return notADocument(`an ADF document holds a version number: found ${describe(version)}`)
	if (!('content' in value)) return success({ type, version })
	const content: unknown = value['content']
	if (!Array.isArray(content)) return notADocument(`an ADF document's content is an array: found ${describe(content)}`)
	const nodes: readonly unknown[] = content
	if (isNodeArray(nodes)) return success({ content: nodes, type, version })
	const unreadable = unreadableNode(nodes)
	return unreadable === undefined ? notADocument('an ADF document holds ADF nodes: one is not') : faulted(unreadable.fault, unreadable.path)
}

export function isAdfNode(value: unknown): value is AdfNode {
	return isNodeArray([value])
}

export function isAdfMark(value: unknown): value is AdfMark {
	if (!isRecord(value) || extraKey(value, markKeys) !== undefined) return false
	if (typeof value['type'] !== 'string') return false
	return !('attrs' in value) || isAttributes(value['attrs'])
}

function isNodeArray(value: readonly unknown[]): value is AdfNode[] {
	return unreadableNode(value) === undefined
}

function unreadableNode(content: readonly unknown[]): { fault: ConvertFault; path: ConvertErrorPath } | undefined {
	const refused = firstRefusal(content, unreadableChildren, nodeRefusal)
	return refused === undefined ? undefined : { fault: { code: 'not-an-adf-document', message: refused.message }, path: refused.path }
}

function unreadableChildren(node: unknown): readonly unknown[] {
	const content: unknown = isRecord(node) ? node['content'] : undefined
	return Array.isArray(content) ? content : []
}

function nodeRefusal(node: unknown): string | undefined {
	if (!isRecord(node)) return `an ADF node is an object: found ${describe(node)}`
	const extra = extraKey(node, nodeKeys)
	if (extra !== undefined) return `an ADF node holds attrs, content, marks, text and type alone: found the key ${extra}`
	const type: unknown = node['type']
	if (typeof type !== 'string') return `an ADF node holds a type string: found ${'type' in node ? describe(type) : 'no type field'}`
	const attrs = 'attrs' in node ? attrsRefusal(node['attrs'], type) : undefined
	if (attrs !== undefined) return attrs
	if ('marks' in node) {
		const marks = marksRefusal(node['marks'], type)
		if (marks !== undefined) return marks
	}
	if ('text' in node && typeof node['text'] !== 'string') return `the text of ${type} is a string: found ${describe(node['text'])}`
	if ('content' in node && !Array.isArray(node['content'])) return `the content of ${type} is an array: found ${describe(node['content'])}`
	return undefined
}

function attrsRefusal(attrs: unknown, type: string): string | undefined {
	if (!isRecord(attrs)) return `the attrs of ${type} is an object: found ${describe(attrs)}`
	if (isJsonValue(attrs)) return undefined
	const key = Object.keys(attrs).find((name) => !isJsonValue(attrs[name]))
	return key === undefined ? `the attrs of ${type} is a plain object: this one is not` : `the ${key} attribute of ${type} holds JSON alone: this one holds a value that is not JSON`
}

function marksRefusal(marks: unknown, type: string): string | undefined {
	if (!Array.isArray(marks)) return `the marks of ${type} is an array: found ${describe(marks)}`
	const index = [...marks].findIndex((mark) => !isAdfMark(mark))
	return index === -1 ? undefined : `the mark at index ${index} of ${type} is not a mark: a mark holds a string type and JSON attrs alone`
}

function isAttributes(value: unknown): value is AdfAttributes {
	return isRecord(value) && isJsonValue(value)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function notADocument(message: string): Result<never> {
	return failure('not-an-adf-document', message, [])
}

function describe(value: unknown): string {
	if (typeof value === 'string') return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value)
	if (typeof value === 'function') return 'a function'
	if (typeof value === 'object' && value !== null) return Array.isArray(value) ? 'an array' : 'an object'
	return String(value)
}

function extraKey(value: Record<string, unknown>, keys: readonly string[]): string | undefined {
	return Object.keys(value).find((key) => !keys.includes(key))
}
