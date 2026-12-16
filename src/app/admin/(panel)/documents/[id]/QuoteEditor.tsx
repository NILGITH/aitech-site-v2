'use client'
import { useActionState, useState } from 'react'
import { saveAndSend, saveQuote } from '@/app/devis-actions'
import { DEFAULT_TITLE, inWords, lineDiscount, lineGross, lineTotal, MODEL_HINT, MODEL_LABEL, money, PERIODS, totals, type QItem, type Quote, type Section } from '@/lib/quotes'

type Row = { sheet: string; qty: string; designation: string; spec: string; unit_price: string; offered: boolean; period: string; discount_type: '' | 'pct' | 'amount'; discount_value: string }
const init = { ok: false, message: '' } as { ok: boolean; message: string; link?: string }

export default function QuoteEditor({ quote, locked, members = [] }: { quote: Quote; locked: boolean; members?: { name: string; email: string }[] }) {
  const [rows, setRows] = useState<Row[]>(quote.items.map((i) => ({ sheet: i.sheet ?? '', qty: String(i.qty), designation: i.designation, spec: i.spec ?? '', unit_price: i.unit_price == null ? '' : String(i.unit_price), offered: i.offered, period: i.period ?? 'Unique', discount_type: i.discount_type ?? '', discount_value: i.discount_value ? String(i.discount_value) : '' })))
  const [sections, setSections] = useState<Section[]>(quote.sections)
  const [tva, setTva] = useState(String(quote.tva_rate))
  const [save, saveAction, saving] = useActionState(saveQuote, init)
  const [send, sendAction, sending] = useActionState(saveAndSend, init)
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const asItems: QItem[] = rows.map((r) => ({ qty: Number(r.qty.replace(',', '.')) || 0, designation: r.designation, spec: r.spec, unit_price: r.unit_price === '' ? null : Number(r.unit_price.replace(/\s/g, '').replace(',', '.')) || 0, offered: r.offered, period: r.period, discount_type: r.discount_type || null, discount_value: Number(r.discount_value.replace(/\s/g, '').replace(',', '.')) || 0 }))
  const t = totals(asItems, Number(tva) || 0)
  const msg: { ok: boolean; message: string; link?: string } = send.message ? send : save
  const [model, setModel] = useState(quote.model ?? (quote.kind === 'devis' ? 'projet' : 'proforma'))
  const isDevis = quote.kind === 'devis'
  const mat = model === 'materiel'
  const offer = isDevis && !mat
  return (
    <form className="qe" action={saveAction}>
      <input type="hidden" name="id" value={quote.id} />
      <input type="hidden" name="items" value={JSON.stringify(rows.map((r) => ({ ...r, qty: r.qty.replace(',', '.'), unit_price: r.unit_price })))} />
      <input type="hidden" name="sections" value={JSON.stringify(sections)} />
      <fieldset disabled={locked} className="qe-set">
        {isDevis && (
          <div className="a-card qe-card">
            <h2 className="h3">Modèle de devis</h2>
            <div className="field"><label htmlFor="e-model">Adapté à la demande</label>
              <select id="e-model" name="model" value={model} onChange={(e) => setModel(e.target.value as typeof model)}>
                {(['materiel', 'projet', 'service', 'formation'] as const).map((m) => <option key={m} value={m}>{MODEL_LABEL[m]}</option>)}
              </select>
              <small className="muted">{MODEL_HINT[model]}</small>
            </div>
            <div className="field"><label htmlFor="e-title">Titre du document</label><input id="e-title" name="doc_title" defaultValue={quote.doc_title ?? ''} placeholder={DEFAULT_TITLE[model]} maxLength={120} /><small className="muted">Affiché sur la page de garde. Laissez vide pour le titre du modèle.</small></div>
          </div>
        )}
        <div className="a-card qe-card">
          <h2 className="h3">Client</h2>
          <div className="two">
            <div className="field"><label htmlFor="e-type">Type de client</label><select id="e-type" name="client_type" defaultValue={quote.client_type}><option value="entreprise">Entreprise ou organisation</option><option value="particulier">Particulier</option></select></div>
            <div className="field"><label htmlFor="e-name">Nom du client (entreprise ou personne) *</label><input id="e-name" name="client_name" required defaultValue={quote.client_name} /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="e-contact">Personne à contacter</label><input id="e-contact" name="contact_name" defaultValue={quote.contact_name ?? ''} /></div>
            <div className="field"><label htmlFor="e-mail">E-mail</label><input id="e-mail" name="email" type="email" defaultValue={quote.email ?? ''} /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="e-phone">Téléphone / WhatsApp</label><input id="e-phone" name="phone" defaultValue={quote.phone ?? ''} /></div>
            <div className="field"><label htmlFor="e-subject">{isDevis ? 'Projet (titre de l’offre) *' : 'Nature des travaux *'}</label><input id="e-subject" name="subject" defaultValue={quote.subject ?? ''} /></div>
          </div>
        </div>

        {offer && (
          <div className="a-card qe-card">
            <h2 className="h3">Contenu de l’offre</h2>
            <div className="field"><label htmlFor="e-intro">Contexte et besoin du client</label><textarea id="e-intro" name="intro" rows={4} defaultValue={quote.intro ?? ''} /></div>
            {sections.map((s, i) => (
              <div key={i} className="qe-sec">
                <div className="field"><label>Titre de la section</label><input value={s.title} onChange={(e) => setSections((x) => x.map((y, k) => (k === i ? { ...y, title: e.target.value } : y)))} /></div>
                <div className="field"><label>Texte (une ligne qui commence par « - » devient une puce)</label><textarea rows={5} value={s.body} onChange={(e) => setSections((x) => x.map((y, k) => (k === i ? { ...y, body: e.target.value } : y)))} /></div>
                <button type="button" className="btn small ghost" onClick={() => setSections((x) => x.filter((_, k) => k !== i))}>Retirer cette section</button>
              </div>
            ))}
            <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setSections((x) => [...x, { title: '', body: '' }])}>Ajouter une section</button>
          </div>
        )}

        <div className="a-card qe-card">
          <h2 className="h3">{isDevis ? 'Offre financière' : 'Lignes de la proforma'}</h2>
          <div className="scroll">
            <table className="qe-lines">
              <thead><tr><th style={{ width: 62 }}>Qté</th><th>Désignation</th>{!mat && <th>{isDevis ? 'Description' : 'Spécification'}</th>}<th style={{ width: 130 }}>Prix unitaire</th><th style={{ width: 80 }}>Offerte</th><th style={{ width: 190 }}>Remise (facultative)</th>{offer && <th style={{ width: 120 }}>Périodicité</th>}<th style={{ width: 120 }}>Total</th><th style={{ width: 40 }}><span className="sr-only">Retirer</span></th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td><input inputMode="decimal" aria-label={`Quantité ligne ${i + 1}`} value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} /></td>
                    <td><input aria-label={`Désignation ligne ${i + 1}`} value={r.designation} onChange={(e) => set(i, { designation: e.target.value })} /></td>
                    {!mat && <td><textarea rows={2} aria-label={`Description ligne ${i + 1}`} value={r.spec} onChange={(e) => set(i, { spec: e.target.value })} /></td>}
                    <td><input inputMode="numeric" aria-label={`Prix unitaire ligne ${i + 1}`} value={r.unit_price} disabled={r.offered} placeholder={r.offered ? 'Offerte' : '0'} onChange={(e) => set(i, { unit_price: e.target.value })} /></td>
                    <td style={{ textAlign: 'center' }}><input type="checkbox" aria-label={`Ligne ${i + 1} offerte`} checked={r.offered} onChange={(e) => set(i, { offered: e.target.checked })} /></td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <select aria-label={`Type de remise ligne ${i + 1}`} value={r.discount_type} disabled={r.offered} onChange={(e) => set(i, { discount_type: e.target.value as Row['discount_type'], discount_value: e.target.value ? r.discount_value : '' })} style={{ width: 84 }}>
                          <option value="">Aucune</option><option value="pct">en %</option><option value="amount">en FCFA</option>
                        </select>
                        <input inputMode="decimal" aria-label={`Valeur de la remise ligne ${i + 1}`} value={r.discount_value} disabled={!r.discount_type || r.offered} placeholder={r.discount_type === 'pct' ? '10' : r.discount_type === 'amount' ? '5000' : ''} onChange={(e) => set(i, { discount_value: e.target.value })} style={{ width: 90 }} />
                      </div>
                    </td>
                    {offer && <td><select aria-label={`Périodicité ligne ${i + 1}`} value={r.period} onChange={(e) => set(i, { period: e.target.value })}>{PERIODS.map((p) => <option key={p}>{p}</option>)}</select></td>}
                    <td className="qe-num">{lineDiscount(asItems[i]) > 0 && <small style={{ display: 'block', textDecoration: 'line-through', opacity: .6 }}>{money(lineGross(asItems[i]))}</small>}{money(lineTotal(asItems[i]))}</td>
                    <td><button type="button" className="qe-x" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, k) => k !== i) : x))}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mat && (
            <div className="qe-fiches">
              <h3 className="h3">Fiches techniques</h3>
              <p className="muted">Une fiche par matériel : une ligne par caractéristique, sous la forme « Caractéristique : valeur » (ex. « Processeur : Intel Core i5 »).</p>
              {rows.map((r, i) => (
                <div key={i} className="field"><label htmlFor={`sh-${i}`}>{r.designation || `Ligne ${i + 1}`}</label><textarea id={`sh-${i}`} rows={5} value={r.sheet} placeholder={'Marque : \nModèle : \nProcesseur : \nMémoire : \nGarantie : '} onChange={(e) => set(i, { sheet: e.target.value })} /></div>
              ))}
            </div>
          )}
          <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setRows((x) => [...x, { sheet: '', qty: '1', designation: '', spec: '', unit_price: '', offered: false, period: 'Unique', discount_type: '', discount_value: '' }])}>Ajouter une ligne</button>
          <div className="qe-tot">
            <div className="field" style={{ maxWidth: 200 }}><label htmlFor="e-tva">TVA</label><select id="e-tva" name="tva_rate" value={tva} onChange={(e) => setTva(e.target.value)}><option value="0">Sans TVA</option><option value="18">TVA 18 %</option></select></div>
            <div className="qe-sum">
              {t.discount > 0 && <><span>Total avant remises : <b>{money(t.gross)} FCFA</b></span><span>Remises : <b>− {money(t.discount)} FCFA</b></span></>}
              {Number(tva) > 0 && <><span>Total HT : <b>{money(t.ht)} FCFA</b></span><span>TVA : <b>{money(t.vat)} FCFA</b></span></>}
              <span className="big">Total{Number(tva) > 0 ? ' TTC' : ''} : <b>{money(t.ttc)} FCFA</b></span>
              <small>{inWords(t.ttc)}</small>
            </div>
          </div>
        </div>

        <div className="a-card qe-card">
          <h2 className="h3">Conditions</h2>
          <div className="two">
            <div className="field"><label htmlFor="e-date">Date d’émission</label><input id="e-date" name="issued_on" type="date" defaultValue={quote.issued_on} /></div>
            <div className="field"><label htmlFor="e-val">Durée de validité (jours)</label><input id="e-val" name="validity_days" inputMode="numeric" defaultValue={quote.validity_days} /></div>
          </div>
          <div className="two">
            <div className="field"><label htmlFor="e-del">{isDevis ? 'Délai de réalisation' : 'Délai de livraison'}</label><input id="e-del" name="delivery" placeholder="ex. 5 jours ouvrés" defaultValue={quote.delivery ?? ''} /></div>
            <div className="field"><label htmlFor="e-pay">Mode de règlement</label><input id="e-pay" name="payment_terms" defaultValue={quote.payment_terms} /></div>
          </div>
          <div className="field"><label htmlFor="e-notes">Remarque ajoutée au document (facultatif)</label><input id="e-notes" name="notes" defaultValue={quote.notes ?? ''} /></div>
        </div>
      </fieldset>

      {!locked && (
        <div className="a-card qe-card">
          <h2 className="h3">Envoi : membres en copie</h2>
          <p className="muted">Ils reçoivent le même e-mail que le client{quote.kind === 'proforma' ? ', avec la proforma en PDF' : ''}. Cochez les membres à mettre en copie.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
            {members.map((m) => <label key={m.email} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="cc" value={m.email} style={{ width: 'auto', minHeight: 0 }} />{m.name}</label>)}
          </div>
          <div className="field"><label htmlFor="e-cc">Autres adresses en copie (séparées par une virgule)</label><input id="e-cc" name="cc_extra" placeholder="ex. comptabilite@entreprise.com" /></div>
        </div>
      )}
      {msg.message && <p role="status" className={msg.ok ? 'notice' : 'notice err'}>{msg.message}{msg.link && <> <a href={msg.link} target="_blank" rel="noreferrer">{msg.link}</a></>}</p>}
      {!locked && (
        <div className="qe-actions">
          <button className="btn" type="submit" disabled={saving || sending}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button className="btn dark" type="submit" formAction={sendAction} disabled={saving || sending}>{sending ? 'Envoi…' : `Enregistrer et envoyer ${isDevis ? 'le devis' : 'la proforma'} au client`}</button>
          <span className="muted">Le client reçoit un lien (e-mail d’abord, WhatsApp à défaut) pour consulter, imprimer et donner son bon pour accord.</span>
        </div>
      )}
    </form>
  )
}
