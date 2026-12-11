import { ACCEPTANCE, inWords, lineTotal, money, totals, type Quote } from '@/lib/quotes'

const dateFr = (d: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

function Foot() {
  return (
    <footer className="qd-foot">
      <p>N° CC : 1803163U / N° RCCM : CI-ABJ-2018-A-01659 / IB : BOA CI 032 01011 005609240019 84</p>
      <p>(00225) 27 22 54 00 53 / 07 48 96 02 31 · infos@aitech-ci.com</p>
      <p>Cocody Cité des Arts, en face de Fin’elle · www.aitech-ci.com</p>
    </footer>
  )
}

function Lines({ text }: { text: string }) {
  return <>{text.split('\n').map((l, i) => l.trim().startsWith('- ') ? <li key={i}>{l.trim().slice(2)}</li> : l.trim() === '' ? null : <p key={i} className={/^[A-ZÉ][^.:;]{1,60}$/.test(l.trim()) ? 'qd-sub' : undefined}>{l}</p>)}</>
}

/** Document imprimable aux couleurs d'AITECH : proforma (modèle « Proforma/Devis/Facture ») ou offre technique et financière. */
export default function QuoteDoc({ q, stamp }: { q: Quote; stamp?: string | null }) {
  const t = totals(q.items, q.tva_rate)
  if (q.kind === 'proforma') {
    return (
      <article className="qd">
        <section className="qd-page">
          <img className="qd-logo" src="/images/logo.png" alt="AITECH" />
          <div className="qd-head">
            <p><u><b>FACTURE PROFORMA N° :</b></u> {q.number}</p>
            <p><u><b>Nature des travaux :</b></u> {q.subject || '—'}</p>
            <p><u><b>Client :</b></u> {q.client_name}{q.contact_name && q.client_type === 'entreprise' ? ` · à l’attention de ${q.contact_name}` : ''}</p>
            <p className="qd-date">Abidjan, le {dateFr(q.issued_on)}</p>
          </div>
          <table className="qd-table">
            <thead><tr><th style={{ width: 52 }}>QTÉ</th><th style={{ width: '24%' }}>Désignation</th><th>Spécification</th><th style={{ width: 96 }}>Prix U. FCFA</th><th style={{ width: 110 }}>Prix total FCFA</th></tr></thead>
            <tbody>
              {q.items.map((i, k) => (
                <tr key={k}>
                  <td>{String(Number(i.qty)).padStart(2, '0')}</td><td>{i.designation}</td><td className="qd-pre">{i.spec}</td>
                  {i.offered ? <td colSpan={2} className="qd-c">Offerte</td> : <><td className="qd-r">{i.unit_price == null ? '' : money(i.unit_price)}</td><td className="qd-r">{money(lineTotal(i))}</td></>}
                </tr>
              ))}
              {q.tva_rate > 0 && <>
                <tr className="qd-sum"><td colSpan={4}>Total HT</td><td className="qd-r">{money(t.ht)}</td></tr>
                <tr className="qd-sum"><td colSpan={4}>TVA {String(q.tva_rate).replace('.', ',')} %</td><td className="qd-r">{money(t.vat)}</td></tr>
              </>}
              <tr className="qd-total"><td colSpan={4}>TOTAL{q.tva_rate > 0 ? ' TTC' : ''}</td><td className="qd-r">{money(t.ttc)}</td></tr>
            </tbody>
          </table>
          <p className="qd-words"><i>Arrêtée la présente facture proforma à la somme de : <b>{inWords(t.ttc)}</b></i></p>
          <div className="qd-nb">
            <p><b>NB :</b></p>
            <ul>
              <li>Durée de validité de l’offre : {q.validity_days} jour{q.validity_days > 1 ? 's' : ''}</li>
              {q.delivery && <li>Délai de livraison : {q.delivery}</li>}
              <li>Mode de règlement : {q.payment_terms}</li>
              {q.notes && <li>{q.notes}</li>}
            </ul>
          </div>
          <div className="qd-sign">
            <div><b>{q.client_name}</b><small>Signature et cachet avec la mention « bon pour accord »</small>{q.accepted_by && <em>Bon pour accord · {q.accepted_by}<br />{new Date(q.accepted_at!).toLocaleDateString('fr-FR')}</em>}</div>
            <div><b>AITECH CI</b>{stamp ? <img className="qd-stamp-img" src={stamp} alt="Cachet AITECH Côte d’Ivoire" /> : <span className="qd-stamp">AITECH<br />Côte d’Ivoire</span>}<small>Petronil DAGA</small></div>
          </div>
          <Foot />
        </section>
      </article>
    )
  }
  return (
    <article className="qd">
      <section className="qd-page qd-cover">
        <img className="qd-logo big" src="/images/logo.png" alt="AITECH" />
        <h1><span>AITECH</span> CÔTE D’IVOIRE</h1>
        <h2>OFFRE TECHNIQUE ET FINANCIÈRE</h2>
        <p className="qd-gold">Projet</p>
        <p className="qd-proj">{q.subject || '—'}</p>
        <h3>{q.client_name}</h3>
        <table className="qd-meta"><tbody>
          <tr><th>Prestataire</th><td>AITECH Côte d’Ivoire</td></tr>
          <tr><th>Client</th><td>{q.client_name}</td></tr>
          <tr><th>Référence</th><td>{q.number}</td></tr>
          <tr><th>Contact</th><td>infos@aitech-ci.com</td></tr>
          <tr><th>Lieu</th><td>Abidjan, Côte d’Ivoire</td></tr>
          <tr><th>Date d’émission</th><td>{dateFr(q.issued_on)}</td></tr>
        </tbody></table>
        <p className="qd-tag">« L’avenir digital de votre entreprise »</p>
      </section>
      <section className="qd-page">
        {q.intro && <><h4>Contexte et besoin</h4><div className="qd-body"><Lines text={q.intro} /></div></>}
        {q.sections.filter((s) => s.title || s.body).map((s, i) => (
          <div key={i}><h4>{s.title}</h4><div className="qd-body"><ul><Lines text={s.body} /></ul></div></div>
        ))}
        <h4>Offre financière</h4>
        <table className="qd-table navy">
          <thead><tr><th>Prestation</th><th>Description</th><th style={{ width: 54 }}>Qté</th><th style={{ width: 110 }}>Montant FCFA</th><th style={{ width: 90 }}>Périodicité</th></tr></thead>
          <tbody>
            {q.items.map((i, k) => (
              <tr key={k}>
                <td><b>{i.designation}</b></td><td className="qd-pre">{i.spec}</td><td className="qd-c">{Number(i.qty)}</td>
                <td className="qd-r">{i.offered ? 'Offerte' : i.unit_price == null ? 'Sur devis' : money(lineTotal(i))}</td><td>{i.period || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="qd-budget"><b>Montant total{q.tva_rate > 0 ? ' HT' : ''} : <span>{money(t.ht)} FCFA</span></b>{q.tva_rate > 0 && <> · TVA {String(q.tva_rate).replace('.', ',')} % : {money(t.vat)} FCFA · <b>TTC : <span>{money(t.ttc)} FCFA</span></b></>}</p>
        <h4>Conditions</h4>
        <ul className="qd-body"><li>Durée de validité de l’offre : {q.validity_days} jours à compter du {dateFr(q.issued_on)}.</li>{q.delivery && <li>Délai de réalisation : {q.delivery}</li>}<li>Mode de règlement : {q.payment_terms}.</li>{q.notes && <li>{q.notes}</li>}</ul>
        <h4>Acceptation de l’offre</h4>
        <p className="qd-body">{ACCEPTANCE}</p>
        <h4>Signatures</h4>
        <div className="qd-signs">
          <div><b>POUR AITECH CÔTE D’IVOIRE</b><p>Nom : Petronil DAGA</p><p>Fonction : ______________________</p><p>Date : ________________________</p>{stamp && <img className="qd-stamp-img" src={stamp} alt="Cachet AITECH Côte d’Ivoire" />}<small>Signature et cachet, précédé de la mention « lu et approuvé »</small></div>
          <div><b>POUR {q.client_name.toUpperCase()}</b><p>Nom : ______________________</p><p>Fonction : ______________________</p><p>Date : {q.accepted_at ? new Date(q.accepted_at).toLocaleDateString('fr-FR') : '________________________'}</p>{q.accepted_by ? <em>Bon pour accord · {q.accepted_by}</em> : <small>Signature et cachet</small>}</div>
        </div>
        <Foot />
      </section>
    </article>
  )
}
