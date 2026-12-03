/**
 * "Boshqa birlikdan olish": copy templates the scope cannot use — those of other units of its subtree (one
 * facility's own, say) and those of the units above that are bound only to other units (another district's; the
 * scope's own list hides them) — into the chosen units. Each copy is a draft owned by this scope and bound to those
 * units, free to edit without touching the source. What the units above share with everyone below is already
 * usable here, so it is never offered.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Landmark, LayoutTemplate, Search } from 'lucide-react'
import type { Id, OrgUnit, ResultTemplate } from '@/domain'
import { unitAncestors } from '@/domain'
import { useDuplicateTemplate } from '@/features/catalog/queries'
import { UnitMultiPicker } from '@/features/org/UnitPicker'
import { errorMessage } from '@/shared/lib/errors'
import { cn } from '@/shared/lib/cn'
import { Badge, Button, Checkbox, EmptyState, Field, Input, Modal, toast } from '@/shared/ui'
import { templateUsableAt, type UnitView } from './galleryFilters'

export function ImportFromUnitModal({ open, onClose, scopeId, units, templates, onImported }: {
  open: boolean; onClose: () => void
  /** the unit the gallery works in — the copies are made from here; target units are picked under it */
  scopeId: Id
  /** the visible organisation tree (flat) */
  units: OrgUnit[]
  /** every template managed from the scope plus the hidden ones bound to other units (the page's kind) */
  templates: ResultTemplate[]
  onImported?: (copies: ResultTemplate[]) => void
}) {
  const { t } = useTranslation()
  const dup = useDuplicateTemplate()
  const [q, setQ] = useState('')
  const [targets, setTargets] = useState<Id[]>([])
  const [picked, setPicked] = useState<Set<Id>>(new Set())
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setQ(''); setPicked(new Set()); setTargets([]) } }, [open])
  const byId = useMemo(() => new Map(units.map((u) => [u.id, u])), [units])
  const unitName = (id: Id) => byId.get(id)?.name ?? '…'
  const known = useMemo(() => new Set(units.map((u) => u.id)), [units])
  // where the copies will be used: the chosen units, or the whole scope when none is chosen
  const views: UnitView[] = useMemo(
    () => (targets.length ? targets : [scopeId]).map((id) => ({ unitId: id, pathIds: new Set(unitAncestors(units, id).map((u) => u.id)), knownIds: known })),
    [targets, scopeId, units, known],
  )
  // everything the target units cannot use yet: owned elsewhere in the subtree, or bound to other units
  const candidates = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return templates
      .filter((x) => !views.every((v) => templateUsableAt(x, v)))
      .filter((x) => !needle || x.name.toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [templates, views, q])
  useEffect(() => { setPicked((s) => new Set([...s].filter((id) => candidates.some((x) => x.id === id)))) }, [candidates])
  const toggle = (id: Id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const all = candidates.length > 0 && candidates.every((x) => picked.has(x.id))

  const run = async () => {
    const chosen = candidates.filter((x) => picked.has(x.id))
    if (!chosen.length) return
    setBusy(true)
    const copies: ResultTemplate[] = []
    try {
      // a copy for the whole scope carries no unit binding (= the owner's whole subtree)
      const unitIds = targets.filter((id) => id !== scopeId)
      for (const x of chosen) copies.push(await dup.mutateAsync({ id: x.id, name: x.name, unitIds, ownerUnitId: scopeId }))
      toast.success(t('catalog.templates.fromUnitDone', { n: copies.length }))
      onImported?.(copies)
      onClose()
    } catch (e) {
      toast.error(errorMessage(e), copies.length ? t('catalog.templates.fromUnitPartial', { n: copies.length }) : undefined)
    } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={t('catalog.templates.fromUnitTitle')} description={t('catalog.templates.fromUnitHint')} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button onClick={run} loading={busy} disabled={picked.size === 0}>{t('catalog.templates.fromUnitImport', { n: picked.size })}</Button></>}>
      <div className="flex flex-col gap-3">
        <Field label={t('catalog.templates.fromUnitTargets')} hint={t('catalog.templates.fromUnitTargetsHint')}>{() => (
          <UnitMultiPicker units={units} rootId={scopeId} value={targets} onChange={setTargets} />
        )}</Field>
        <div className="flex flex-wrap items-center gap-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('catalog.templates.searchPh')} leftIcon={<Search />} className="flex-1 min-w-[200px]" />
          {candidates.length > 0 && <Checkbox checked={all} onChange={(e) => setPicked(e.target.checked ? new Set(candidates.map((x) => x.id)) : new Set())} label={<span className="text-[13px]">{t('catalog.templates.selectAll')}</span>} />}
        </div>
        {candidates.length === 0 ? (
          <EmptyState icon={<LayoutTemplate />} title={t('catalog.templates.fromUnitEmpty')} className="py-8" />
        ) : (
          <ul className="max-h-[48vh] divide-y divide-line/70 overflow-y-auto rounded-[var(--radius)] border border-line">
            {candidates.map((x) => {
              const on = picked.has(x.id)
              const bound = x.unitIds ?? []
              return (
                <li key={x.id}>
                  {/* the row toggles the choice; the checkbox has its own label, so the row must not be one (nested labels double-toggle) */}
                  <div role="checkbox" aria-checked={on} tabIndex={0} onClick={() => toggle(x.id)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(x.id) } }}
                    className={cn('flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-surface-2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40', on && 'bg-brand-soft/30')}>
                    <span onClick={(e) => e.stopPropagation()}><Checkbox checked={on} onChange={() => toggle(x.id)} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{x.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-3">
                        <Badge size="sm" tone={x.status === 'active' ? 'ok' : x.status === 'archived' ? 'neutral' : 'warn'} dot>{t(`catalog.templates.status.${x.status}`)}</Badge>
                        <span className="inline-flex items-center gap-1"><Landmark className="size-3.5" />{t('catalog.owner.label')}: {unitName(x.ownerUnitId)}</span>
                        <span>· {bound.length ? bound.map(unitName).join(' · ') : t('catalog.templates.allUnits')}</span>
                        <span>· v{x.version}</span>
                      </span>
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Modal>
  )
}
