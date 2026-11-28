import type { AdfMark, AdfNode } from '../../../adf/document.ts'
import type { Attributes } from './tags.ts'
import type { Holder } from './holders.ts'
import { centeredImage, externalMedia } from '../../../adf/plain-image.ts'
import { identicalMarks } from '../../../adf/text-runs.ts'
import { imageAside } from '../../../adf/image-aside.ts'
import { linkAttrs, linkMarkFrom } from '../../../adf/mark-attributes.ts'
import { nodeAttrs } from '../../../adf/document.ts'
import { put } from './holders.ts'
import { titled } from './tags.ts'

// The inline nodes since the last block boundary.
export type Line = LineItem[]

// An open link: `asides` holds the (image) of each image inside it, standing after the link.
export type Link = { asides: AdfNode[][] }

// An image in the line being read: `media` is what it reads as where it turns out to stand alone in its paragraph.
type LineImage = { aside: AdfNode[] | undefined; link: Link | undefined; media: AdfNode }

// A node of the line being read: `image` is set on an image's text, and `aside` on each node of an (image).
type LineItem = { aside: boolean; image: LineImage | undefined; node: AdfNode }

export function lineText(node: AdfNode): LineItem {
	return { aside: false, image: undefined, node }
}

export function textNode(text: string, marks: AdfMark[]): AdfNode {
	return marks.length === 0 ? { text, type: 'text' } : { marks, text, type: 'text' }
}

// An image alone in its paragraph reads as the image; anywhere else as its alt text, its URL where it has none, linked to the image, and inside a link as the link's text with ` (image)` after the link (docs/decisions.md, An image reads as an image only alone in its paragraph).
export function readImage(line: Line, attributes: Attributes, marks: AdfMark[], link: Link | undefined): void {
	const src = attributes.get('src')
	const alt = attributes.get('alt') ?? ''
	if (src === undefined) {
		if (alt !== '') line.push(lineText(textNode(alt, marks)))
		return
	}
	const image = titled(src, attributes)
	const around = marks.find(({ type }) => type === 'link')
	const linked = around === undefined ? undefined : linkAttrs(nodeAttrs(around))
	const caption: AdfNode[] = image.title === undefined ? [] : [{ content: [{ text: image.title, type: 'text' }], type: 'caption' }]
	const reached = linked === undefined || (linked.href === src && (image.title === undefined || image.title === linked.title))
	const aside = reached ? undefined : imageAside((text) => [{ marks: [linkMarkFrom(image)], text, type: 'text' }])
	if (aside !== undefined) link?.asides.push(aside)
	const node = textNode(alt === '' ? src : alt, linked === undefined ? [...marks, linkMarkFrom(image)] : marks)
	line.push({ aside: false, image: { aside, link, media: centeredImage([externalMedia(alt, src, linked), ...caption]) }, node })
}

// Ends the line at a block boundary: it is a paragraph of its holder, or the next line of the paragraph, heading or summary it stands in.
export function flushLine(line: Line, holder: Holder): void {
	const items = line.splice(0)
	const [image, second] = items.flatMap((item) => (item.image === undefined ? [] : [item.image]))
	const alone = second === undefined && items.every((item) => item.aside || item.image !== undefined || item.node.text === ' ') ? image : undefined
	const nodes = shownLine(items.map(({ node }) => node))
	if (nodes.length === 0) return
	if (alone?.link?.asides.at(-1) === alone?.aside) alone?.link?.asides.pop()
	if (holder.kind !== 'text') {
		put(holder, alone === undefined ? { content: nodes, type: 'paragraph' } : alone.media)
		return
	}
	holder.image = holder.content.length === 0 && holder.type === 'paragraph' ? alone?.media : undefined
	if (holder.content.length > 0) holder.content.push({ type: 'hardBreak' })
	for (const node of nodes) holder.content.push(node)
}

// The line as a browser shows it (CSS Text §4.1.1 and §4.1.2): each run of white space one space, none at the line's edges or beside a break, and no break ending the line. Text nodes side by side holding the same marks are one.
function shownLine(line: readonly AdfNode[]): AdfNode[] {
	const shown: AdfNode[] = []
	let atEdge = true
	for (const node of line) {
		const last = shown.at(-1)
		const text: string = atEdge && node.text?.startsWith(' ') === true ? node.text.slice(1) : (node.text ?? '')
		if (node.type !== 'text') {
			if (node.type === 'hardBreak') trimEnd(shown)
			atEdge = node.type === 'hardBreak'
			shown.push(node)
		} else if (text !== '') {
			atEdge = text.endsWith(' ')
			if (last?.type === 'text' && identicalMarks(last.marks ?? [], node.marks ?? [])) shown[shown.length - 1] = { ...last, text: (last.text ?? '') + text }
			else shown.push({ ...node, text })
		}
	}
	trimEnd(shown)
	while (shown.at(-1)?.type === 'hardBreak') shown.pop()
	return shown
}

function trimEnd(shown: AdfNode[]): void {
	const last = shown.at(-1)
	if (last?.type !== 'text' || last.text?.endsWith(' ') !== true) return
	shown.pop()
	if (last.text !== ' ') shown.push({ ...last, text: last.text.slice(0, -1) })
}
