import type { AdfNode } from '../../adf/document.ts'
import type { InlineNodeModel } from '../../adf/inline-nodes.ts'
import { nodeAttrs } from '../../adf/document.ts'
import { spellAttributes, spellVocabulary } from './syntax.ts'
import { spellEmptyKeys } from './empty-keys.ts'
import { vocabularyPairs } from '../../adf/attribute-vocabulary.ts'

export function spellInlineNodeAttributes(node: AdfNode, model: InlineNodeModel): string | undefined {
	const pairs = vocabularyPairs(nodeAttrs(node), model.attributes, model.textAttribute === undefined ? [] : [model.textAttribute])
	const spelled = pairs === undefined ? undefined : spellVocabulary(pairs)
	return spelled?.ok === true ? spellAttributes([...spelled.value, ...spellEmptyKeys(node)]) : undefined
}
