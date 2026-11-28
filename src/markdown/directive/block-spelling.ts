import type { AdfNode } from '../../adf/document.ts'
import type { BlockNodeModel } from '../../adf/block-nodes.ts'
import { attributeNestingMessage } from '../../adf/nesting-level.ts'
import { blockArgument, marksAttribute, spellBlockMarks } from './block.ts'
import { failure, success, type ConvertErrorPath, type Result } from '../../result.ts'
import { isBareToken, spellAttributes, spellDirectiveOpener, spellVocabulary } from './syntax.ts'
import { nodeAttrs, nodeMarks } from '../../adf/document.ts'
import { spellEmptyKeys } from './empty-keys.ts'
import { vocabularyPairs } from '../../adf/attribute-vocabulary.ts'

export function spellBlockDirectiveOpener(node: AdfNode, model: BlockNodeModel, path: ConvertErrorPath, spelledByBody: readonly string[] = []): Result<string> | undefined {
	const argumentAttribute = blockArgument(node.type)
	const slot = bareArgument(node, argumentAttribute)
	if (slot === undefined) return undefined
	const spelled = argumentAttribute === undefined ? spelledByBody : [argumentAttribute, ...spelledByBody]
	const pairs = vocabularyPairs(nodeAttrs(node), model.attributes, spelled)
	if (pairs === undefined) return undefined
	const spelledVocabulary = spellVocabulary(pairs)
	if (!spelledVocabulary.ok) return spelledVocabulary
	const spelledPairs = [...spelledVocabulary.value, ...spellEmptyKeys(node)]
	const marks = nodeMarks(node)
	if (marks.length > 0) {
		const spelling = spellBlockMarks(marks)
		if (spelling === undefined) return failure('unsupported-nesting-depth', attributeNestingMessage(marksAttribute, node.type), path)
		if (!spelling.ok) return spelling
		spelledPairs.push([marksAttribute, spelling.value])
	}
	return success(spellDirectiveOpener(node.type, slot.argument, spellAttributes(spelledPairs)))
}

// `undefined` where the argument slot holds a value no bare token spells.
function bareArgument(node: AdfNode, argumentAttribute: string | undefined): { argument: string | undefined } | undefined {
	const value = argumentAttribute === undefined ? undefined : nodeAttrs(node)[argumentAttribute]
	if (value === undefined) return { argument: undefined }
	return typeof value === 'string' && isBareToken(value) ? { argument: value } : undefined
}
