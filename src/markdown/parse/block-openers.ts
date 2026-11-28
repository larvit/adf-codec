import type { Claims } from '../flavour.ts'
import { atxHeading, claimsPipeLine, isThematicBreak, openingCodeFence, openingHtmlBlock } from '../commonmark/grammar.ts'
import { readDirectiveLine } from '../directive/syntax.ts'

// Whether the line opens a block other than a paragraph, a setext underline or indented code.
export function opensBlock(claims: Claims, opener: string): boolean {
	if ((claims.directives && readDirectiveLine(opener) !== undefined) || (claims.pipeTables !== false && claimsPipeLine(opener)) || isThematicBreak(opener)) return true
	return atxHeading(opener) !== undefined || openingCodeFence(opener) !== undefined || openingHtmlBlock(opener, true) !== undefined
}
