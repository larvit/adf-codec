import type { AdfMark } from '../../../adf/document.ts'
import { containerElements, headingLevel } from '../../block-elements.ts'

// WHATWG HTML §15.3.3, §15.3.7, §15.3.10 and §15.3.13: what a browser shows as a block, less what `mappedNode` reads as a node.
const blockElements: ReadonlySet<string> = new Set([
	'address',
	'article',
	'aside',
	'body',
	'caption',
	'center',
	'colgroup',
	'dd',
	'dialog',
	'dir',
	'div',
	'dl',
	'dt',
	'fieldset',
	'figcaption',
	'figure',
	'footer',
	'form',
	'header',
	'hgroup',
	'html',
	'legend',
	'listing',
	'main',
	'menu',
	'nav',
	'optgroup',
	'option',
	'plaintext',
	'search',
	'section',
	'tbody',
	'tfoot',
	'thead',
	'xmp',
])
export const cellTypes: Readonly<Record<string, string>> = { td: 'tableCell', th: 'tableHeader' }
export const containerTypes: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(containerElements).map(([type, element]) => [element, type]))
// The start tags WHATWG HTML §13.2.6.4.4, the in-head insertion mode, keeps in a `<head>`.
export const headContent: ReadonlySet<string> = new Set(['base', 'basefont', 'bgsound', 'link', 'meta', 'noframes', 'noscript', 'script', 'style', 'template', 'title'])
// WHATWG HTML §15.3.1: what a browser shows none of.
export const hiddenElements: ReadonlySet<string> = new Set(['area', 'base', 'basefont', 'datalist', 'head', 'link', 'meta', 'noembed', 'noframes', 'param', 'rp', 'script', 'style', 'template', 'title'])
// WHATWG HTML §15.3.4: the elements a browser shows as each mark.
export const markElements: ReadonlyMap<string, AdfMark> = new Map<string, AdfMark>([
	['b', { type: 'strong' }],
	['cite', { type: 'em' }],
	['code', { type: 'code' }],
	['del', { type: 'strike' }],
	['dfn', { type: 'em' }],
	['em', { type: 'em' }],
	['i', { type: 'em' }],
	['ins', { type: 'underline' }],
	['kbd', { type: 'code' }],
	['s', { type: 'strike' }],
	['samp', { type: 'code' }],
	['strike', { type: 'strike' }],
	['strong', { type: 'strong' }],
	['sub', { attrs: { type: 'sub' }, type: 'subsup' }],
	['sup', { attrs: { type: 'sup' }, type: 'subsup' }],
	['tt', { type: 'code' }],
	['u', { type: 'underline' }],
	['var', { type: 'em' }],
])
// WHATWG HTML §13.1.2: the elements whose text holds no tag.
export const rawTextElements: ReadonlySet<string> = new Set(['script', 'style'])
export const tableParts: ReadonlySet<string> = new Set(['table', 'td', 'th', 'tr'])
// The elements holding no content and taking no end tag: WHATWG HTML §13.1.2, and §13.2.6.4 for the obsolete `<basefont>` and `<param>`.
export const voidElements: ReadonlySet<string> = new Set(['area', 'base', 'basefont', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])

export function isBlock(name: string): boolean {
	return blockElements.has(name) || name === 'summary' || endsParagraph(name)
}

export function endsParagraph(name: string): boolean {
	return Object.hasOwn(containerTypes, name) || Object.hasOwn(cellTypes, name) || headingLevel(name) > 0 || ['details', 'li', 'p', 'pre', 'table', 'tr'].includes(name)
}

export function isCell(type: string): boolean {
	return type === 'tableCell' || type === 'tableHeader'
}
