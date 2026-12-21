import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const clientPath = (...parts) => path.join(projectRoot, 'client', ...parts);
const readClientFile = (...parts) => readFile(clientPath(...parts), 'utf8');

describe('Frontend routes and access rules', () => {
  it('has a public homepage with the product headline and demo actions', async () => {
    const source = await readClientFile('src', 'app', 'page.tsx');
    assert.match(source, /Engineering Operations/i);
    assert.match(source, /View Live Demo/i);
    assert.match(source, /Explore Platform/i);
  });

  it('uses real Clerk sign-in and sign-up pages', async () => {
    const signIn = await readClientFile('src', 'app', 'sign-in', '[[...sign-in]]', 'page.tsx');
    const signUp = await readClientFile('src', 'app', 'sign-up', '[[...sign-up]]', 'page.tsx');
    assert.match(signIn, /<SignIn\b/);
    assert.match(signUp, /<SignUp\b/);
  });

  it('protects private routes through Clerk and keeps only intended routes public', async () => {
    const proxy = await readClientFile('src', 'proxy.ts');
    assert.match(proxy, /auth\.protect\(\)/);
    assert.match(proxy, /\/sign-in/);
    assert.match(proxy, /\/sign-up/);
  });
});
