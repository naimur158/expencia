import { describe, expect, it } from 'vitest';
import { cleanConnection, parseRepoInput } from './connection';

describe('parseRepoInput', () => {
  it('accepts owner/repo', () => {
    expect(parseRepoInput('naimur/expencia-data')).toEqual({
      owner: 'naimur',
      repo: 'expencia-data',
    });
  });

  it('accepts a pasted repo URL, which is what people actually do', () => {
    expect(parseRepoInput('https://github.com/naimur/expencia-data')).toEqual({
      owner: 'naimur',
      repo: 'expencia-data',
    });
  });

  it('tolerates the trailing slash, .git suffix and deep links', () => {
    const expected = { owner: 'naimur', repo: 'expencia-data' };
    expect(parseRepoInput('https://github.com/naimur/expencia-data/')).toEqual(expected);
    expect(parseRepoInput('https://github.com/naimur/expencia-data.git')).toEqual(
      expected,
    );
    expect(parseRepoInput('https://github.com/naimur/expencia-data/settings')).toEqual(
      expected,
    );
    expect(parseRepoInput('  naimur/expencia-data  ')).toEqual(expected);
  });

  it('rejects anything that is not a repo', () => {
    expect(parseRepoInput('')).toBeNull();
    expect(parseRepoInput('naimur')).toBeNull();
    expect(parseRepoInput('https://example.com/a/b')).toBeNull();
  });
});

describe('cleanConnection', () => {
  it('strips the whitespace and slashes a paste tends to bring along', () => {
    expect(
      cleanConnection({
        owner: ' naimur ',
        repo: '/expencia-data/',
        branch: '',
        path: '/data/db.json',
        token: '  github_pat_abc  ',
      }),
    ).toEqual({
      owner: 'naimur',
      repo: 'expencia-data',
      branch: 'main',
      path: 'data/db.json',
      token: 'github_pat_abc',
    });
  });

  it('falls back to sensible defaults for branch and path', () => {
    const cleaned = cleanConnection({
      owner: 'a',
      repo: 'b',
      branch: '  ',
      path: '  ',
      token: 't',
    });

    expect(cleaned.branch).toBe('main');
    expect(cleaned.path).toBe('db.json');
  });
});
