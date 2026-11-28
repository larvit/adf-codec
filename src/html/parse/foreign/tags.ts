import type { LinkAttrs } from '../../../adf/mark-attributes.ts'
import { readEntityReference } from '../../../entity-references.ts'

export type Attributes = ReadonlyMap<string, string>

export type Tag = { attributes: Attributes; end: number; name: string }

const attribute = /[\t\n\f\r /]*([^\t\n\f\r />][^\t\n\f\r />=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r >]*)))?/y
const endTag = /<\/([a-zA-Z][^\t\n\f\r />]*)[^>]*>?/y
const startTagName = /<([a-zA-Z][^\t\n\f\r />]*)/y
const tagEnd = /[\t\n\f\r /]*>/y
export const whitespace = /[\t\n\f\r ]+/g

// Where the text goes on after the first `closer` from `from`, the end of the HTML where none stands.
export function after(html: string, closer: string, from: number): number {
	const found = html.indexOf(closer, from)
	return found < 0 ? html.length : found + closer.length
}

export function afterRawText(html: string, name: string, from: number): number {
	const closer = new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'gi')
	closer.lastIndex = from
	const found = closer.exec(html)
	return found === null ? html.length : after(html, '>', found.index)
}

// The end tag at `index`, its name in lower case; `undefined` where none stands there.
export function readEndTag(html: string, index: number): { end: number; name: string } | undefined {
	endTag.lastIndex = index
	const ended = endTag.exec(html)
	return ended === null ? undefined : { end: index + ended[0].length, name: (ended[1] ?? '').toLowerCase() }
}

// `undefined` where no start tag stands at `index`; `end` is -1 where the HTML ends inside the tag, which a browser drops. One attribute a match, as `scanStartTag` reads them.
export function readTag(html: string, index: number): Tag | undefined {
	startTagName.lastIndex = index
	const name = startTagName.exec(html)?.[1]?.toLowerCase()
	if (name === undefined) return undefined
	const attributes = new Map<string, string>()
	let at = index + 1 + name.length
	for (;;) {
		tagEnd.lastIndex = at
		const closed = tagEnd.exec(html)
		if (closed !== null) return { attributes, end: at + closed[0].length, name }
		attribute.lastIndex = at
		const match = attribute.exec(html)
		if (match === null) return { attributes, end: -1, name }
		const key = (match[1] ?? '').toLowerCase()
		if (!attributes.has(key)) attributes.set(key, decoded(match[2] ?? match[3] ?? match[4] ?? ''))
		at += match[0].length
	}
}

export function decoded(spelled: string): string {
	const pieces: string[] = []
	let from = 0
	for (let at = spelled.indexOf('&'); at >= 0; at = spelled.indexOf('&', at + 1)) {
		const reference = readEntityReference(spelled, at)
		if (reference === undefined) continue
		pieces.push(spelled.slice(from, at), reference.text)
		from = at + reference.length
	}
	return pieces.join('') + spelled.slice(from)
}

export function claimsDialect(attributes: Attributes): boolean {
	return attributes.has('data-adf') || (attributes.get('class') ?? '').split(whitespace).some((token) => token.startsWith('adf-'))
}

export function languageOf(attributes: Attributes): string | undefined {
	const named = (attributes.get('class') ?? '').split(whitespace).find((token) => token.startsWith('language-') && token.length > 'language-'.length)
	return named?.slice('language-'.length)
}

export function titled(href: string, attributes: Attributes): LinkAttrs {
	const title = attributes.get('title')
	return title === undefined || title === '' ? { href } : { href, title }
}
