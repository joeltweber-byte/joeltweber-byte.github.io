// Where someone signs in and says yes before an assistant (Claude, Gemini)
// may use Stash. Supabase's OAuth server sends people here with an
// authorization_id, and gets the answer back.
//
// Nothing in here is secret. The sign-in is only kept while the page is open.
'use strict';

const show = (id) => {
  for (const section of document.querySelectorAll('section')) {
    section.hidden = section.id !== id;
  }
  document.querySelector(`#${id} h1`)?.scrollIntoView({ block: 'nearest' });
};
const at = (id) => document.getElementById(id);
const problem = (text = '') => { at('problem').textContent = text; };
const note = (text) => { at('note-text').textContent = text; show('note'); };

const askId = new URLSearchParams(location.search).get('authorization_id');
const client = supabase.createClient(
  'https://pqnqzxlxhrgxicazrexd.supabase.co',
  'sb_publishable_qYahzzix_5IN-g0eF5yVkw_apMI2etz',
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
);

// The addresses that Claude and Gemini send people back to. Exact ones only:
// other addresses of theirs can hold pages that anyone made.
const known = {
  'claude.ai': 'Claude',
  'claude.com': 'Claude',
  'gemini.google.com': 'Gemini',
  'oauth-redirect.googleusercontent.com': 'Gemini',
};
function whoIs(address) {
  const { protocol, hostname, host } = new URL(address);
  if (protocol === 'https:' && Object.hasOwn(known, host)) return { name: known[host], host, known: true };
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  if (local) return { name: 'an app on this computer', host: 'this computer', known: true };
  return { name: 'an unknown app', host: host || protocol, known: false };
}

async function afterSignIn() {
  problem();
  show('wait');
  const { data, error } = await client.auth.oauth.getAuthorizationDetails(askId);
  if (error) {
    note('This request has run out or was already answered. Go back to the assistant and connect again.');
    return;
  }
  // Already allowed before.
  if (!data.authorization_id) {
    location.assign(data.redirect_url);
    return;
  }
  const who = whoIs(data.redirect_uri);
  at('title').textContent = `Let ${who.name} use Stash?`;
  at('client').textContent = data.client.name || 'nothing';
  at('host').textContent = who.host;
  at('me').textContent = data.user.email;
  at('unknown').hidden = who.known;
  show('consent');
}

async function answer(yes) {
  problem();
  const buttons = [at('allow'), at('deny')];
  for (const button of buttons) button.disabled = true;
  const options = { skipBrowserRedirect: true };
  const { data, error } = yes
    ? await client.auth.oauth.approveAuthorization(askId, options)
    : await client.auth.oauth.denyAuthorization(askId, options);
  if (error) {
    for (const button of buttons) button.disabled = false;
    problem("That didn't work. Try again, or start over from the assistant.");
    return;
  }
  location.assign(data.redirect_url);
}

at('allow').addEventListener('click', () => answer(true));
at('deny').addEventListener('click', () => answer(false));
at('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  problem();
  const button = at('form').querySelector('button');
  button.disabled = true;
  const { error } = await client.auth.signInWithPassword({
    email: at('email').value.trim(),
    password: at('password').value,
  });
  button.disabled = false;
  if (error) {
    problem(error.code === 'invalid_credentials'
      ? "That email and password don't match."
      : "Signing in didn't work. Check your connection and try again.");
    return;
  }
  at('password').value = '';
  await afterSignIn();
});

// Google gets the fingerprint of a random word and signs it; Supabase gets
// the word. So a sign-in that was caught elsewhere can't be used here.
async function googleButton() {
  const word = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((n) => n.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(word));
  const nonce = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    google.accounts.id.initialize({
      client_id: '494938828282-2betr3fam2jf6jl8taglk5cb8d88aiv0.apps.googleusercontent.com',
      nonce,
      callback: async ({ credential }) => {
        problem();
        const { error } = await client.auth.signInWithIdToken({ provider: 'google', token: credential, nonce: word });
        if (error) {
          problem("Signing in with Google didn't work. Use the Google account you use in Stash.");
          return;
        }
        await afterSignIn();
      },
    });
    google.accounts.id.renderButton(at('google'), { theme: 'outline', size: 'large', text: 'signin_with', width: 320 });
  };
  document.head.append(script);
}

if (window.top !== window.self) {
  // Never inside another site, where a click could be tricked out of someone.
  note('Open this page by itself, not inside another one.');
} else if (!askId) {
  note('To connect an assistant, start there: add Stash as a connector in Claude, or as a custom app in Gemini. It sends you here to say yes.');
} else {
  show('sign-in');
  googleButton();
}
