// Contact form (P14) and Privacy actions (P15). Neither can work without
// the API (G23 contact endpoint, G24 export), so they say so (G54) rather
// than pretending a message was sent or a copy is on its way.
import { useState } from 'preact/hooks';
import Accordion from '../components/Accordion';
import { Select, TextField } from '../components/Fields';
import { SOON } from './soon';

export function ContactFaq() {
  return (
    <Accordion
      items={[
        { q: 'The price was different when I tried to book', a: 'Fares change quickly, and sites sometimes show slightly different prices to signed-in visitors. If it was more than a few percent off, use “Price was different” on the alert and we’ll re-check it.' },
        { q: 'How do you decide something is a deal?', a: 'We compare each fare with what that trip normally costs on those dates. It has to be below the cheapest normal price, save at least ₹4,000, have at most one stop, and still be there when we check again.' },
        { q: 'Do you sell tickets?', a: 'No. You book directly with the airline or a travel site. We never take payment for flights.' },
      ]}
    />
  );
}

export function ContactForm() {
  const [note, setNote] = useState(false);
  return (
    <form class="fd-form" style="gap: 16px" onSubmit={(e) => { e.preventDefault(); setNote(true); }}>
      <h2>Send us a message</h2>
      <Select label="About" size={44} name="topic" options={['A deal or a price', 'My alerts', 'Plus and billing', 'Something else']} />
      <TextField label="Your email" type="email" size={44} name="email" autocomplete="email" />
      <TextField label="Message" type="textarea" name="message" placeholder="If it's about a deal, tell us the route and dates." />
      <button type="submit" class="fd-btn fd-btn--primary fd-btn--52">Send message</button>
      <p role="status" class={note ? 'fd-banner fd-banner--warn' : 'visually-hidden'}>{note ? SOON.contact : ''}</p>
      <p class="fd-small" style="font-size: 13px">Or email [SUPPORT EMAIL]. We usually reply within [REPLY TIME].</p>
    </form>
  );
}

export function DownloadData() {
  const [note, setNote] = useState(false);
  return (
    <>
      <button type="button" class="fd-btn fd-btn--outline-soft fd-btn--44" onClick={() => setNote(true)}>Download my data</button>
      <span role="status" class={note ? 'fd-small' : 'visually-hidden'} style="flex-basis: 100%">{note ? SOON.download : ''}</span>
    </>
  );
}
