import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Note } from '../types/note';
import { createTestRepository, renderApp } from './renderApp';

type Repo = ReturnType<typeof createTestRepository>;

async function seed(patch: { title?: string; content?: string } = {}) {
  const repository = createTestRepository();
  const note = await repository.createNote();
  const updated = await repository.updateNote(note.id, patch, 'seed');
  return { repository, note: updated };
}

async function stored(repository: Repo, id: string): Promise<Note> {
  const result = await repository.openNote(id, { key: null });
  if (result.status === 'open') return result.note;
  throw new Error(`note ${id} is ${result.status}`);
}

const asGuest = (note: Note, key = note.access.shareKey) => `/n/${note.id}?k=${key}&as=guest`;

describe('landing page', () => {
  it('creates a note and opens the editor ready for typing', async () => {
    const user = userEvent.setup();
    const { repository } = renderApp('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Open. Write. Share.');
    expect(screen.getByText(/local mode/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create a note/i }));
    const content = await screen.findByRole('textbox', { name: 'Note' });
    expect(content).toHaveFocus();
    expect(await repository.listOwnedNotes()).toHaveLength(1);
  });

  it('lists recent notes', async () => {
    const { repository, note } = await seed({ title: 'Trip ideas', content: 'Lisbon' });
    renderApp('/', repository);
    const link = await screen.findByRole('link', { name: /trip ideas/i });
    expect(link).toHaveAttribute('href', `/n/${note.id}`);
  });
});

describe('editor', () => {
  it('autosaves title and content, preserving line breaks across reloads', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    const view = renderApp(`/n/${note.id}`, repository);
    await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Meeting notes');
    await user.type(screen.getByRole('textbox', { name: 'Note' }), 'First{Enter}Second');
    expect(screen.getByTestId('save-status')).toHaveAttribute('data-state', 'pending');
    await waitFor(() => expect(screen.getByTestId('save-status')).toHaveAttribute('data-state', 'saved'));
    const saved = await stored(repository, note.id);
    expect(saved.title).toBe('Meeting notes');
    expect(saved.content).toBe('First\nSecond');

    view.unmount();
    renderApp(`/n/${note.id}`, createTestRepository());
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Meeting notes');
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('First\nSecond');
  });

  it('flushes pending edits when the editor unmounts', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    const view = renderApp(`/n/${note.id}`, repository);
    await user.type(await screen.findByRole('textbox', { name: 'Note' }), 'quick');
    view.unmount();
    await waitFor(async () => expect((await stored(repository, note.id)).content).toBe('quick'));
  });

  it('handles pasted multi-line content', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('textbox', { name: 'Note' }));
    await user.paste('a\n\nb\tc');
    await waitFor(async () => expect((await stored(repository, note.id)).content).toBe('a\n\nb\tc'));
  });

  it('applies changes from someone else without losing the caret', async () => {
    const { repository, note } = await seed({ content: 'hello world' });
    renderApp(`/n/${note.id}`, repository);
    const content = (await screen.findByRole('textbox', { name: 'Note' })) as HTMLTextAreaElement;
    content.focus();
    content.setSelectionRange(5, 5);
    await createTestRepository().updateNote(note.id, { content: '>> hello world' }, 'other-tab');
    await waitFor(() => expect(content.value).toBe('>> hello world'));
    expect(content.selectionStart).toBe(8);
    expect(screen.getByTestId('save-status')).toHaveAttribute('data-state', 'synced');
  });

  it('keeps both people’s text when they edit at the same time', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed({ content: 'line one\nline two' });
    renderApp(`/n/${note.id}`, repository);
    const content = (await screen.findByRole('textbox', { name: 'Note' })) as HTMLTextAreaElement;
    // We start typing at the start; before our save, someone else appends a line.
    await user.click(content);
    content.setSelectionRange(0, 0);
    await user.keyboard('>> ');
    await createTestRepository().updateNote(note.id, { content: 'line one\nline two\nline three' }, 'other', {
      content: 'line one\nline two',
    });
    await waitFor(() => expect(content.value).toBe('>> line one\nline two\nline three'));
    await waitFor(async () => expect((await stored(repository, note.id)).content).toBe('>> line one\nline two\nline three'));
  });
});

describe('sharing', () => {
  it('copies the share link and reports failures', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    const dialog = screen.getByRole('dialog', { name: 'Share' });
    const url = `http://localhost:3000/n/${note.id}?k=${note.access.shareKey}`;
    expect(within(dialog).getByRole('textbox', { name: 'Share link' })).toHaveValue(url);

    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(within(dialog).getByRole('button', { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(url);
    expect(within(dialog).getByText('Link copied to clipboard.')).toBeInTheDocument();

    writeText.mockRejectedValueOnce(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    await user.click(within(dialog).getByRole('button', { name: /copied|copy link/i }));
    expect(await within(dialog).findByText(/couldn’t access the clipboard/i)).toBeInTheDocument();
  });

  it('changes link access, sets a password and resets the link', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    const dialog = screen.getByRole('dialog', { name: 'Share' });

    await user.click(within(dialog).getByRole('radio', { name: 'Can view' }));
    await waitFor(async () => expect((await stored(repository, note.id)).access.mode).toBe('view'));
    expect(within(dialog).getByRole('radio', { name: 'Can view' })).toBeChecked();

    await user.click(within(dialog).getByRole('switch', { name: 'Password' }));
    await user.type(within(dialog).getByLabelText('New password'), 'demo-pass');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await stored(repository, note.id)).access.password).not.toBeNull());
    expect(within(dialog).getByRole('switch', { name: 'Password' })).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: 'Reset link' }));
    await user.click(within(dialog).getByRole('button', { name: 'Reset link' }));
    await waitFor(async () => expect((await stored(repository, note.id)).access.shareKey).not.toBe(note.access.shareKey));

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('shared note access', () => {
  it('opens an editable note for guests with the link', async () => {
    const { repository, note } = await seed({ content: 'shared text' });
    renderApp(asGuest(note), repository);
    expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveValue('shared text');
    expect(screen.getByText(/previewing as a guest/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
  });

  it('is read-only in view mode', async () => {
    const { repository, note } = await seed({ content: 'read me' });
    await repository.updatePermissions(note.id, { mode: 'view' }, 'owner');
    renderApp(asGuest(note), repository);
    expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveAttribute('readonly');
    expect(screen.getByText('View only')).toBeInTheDocument();
  });

  it('explains disabled, revoked and invalid links', async () => {
    const { repository, note } = await seed();
    await repository.updatePermissions(note.id, { mode: 'disabled' }, 'owner');
    const view = renderApp(asGuest(note), repository);
    expect(await screen.findByRole('heading', { name: 'Link access is turned off' })).toBeInTheDocument();
    view.unmount();

    await repository.updatePermissions(note.id, { mode: 'edit' }, 'owner');
    await repository.rotateShareKey(note.id, 'owner');
    const revoked = renderApp(asGuest(note), repository);
    expect(await screen.findByRole('heading', { name: 'This link was revoked' })).toBeInTheDocument();
    revoked.unmount();

    renderApp(`/n/${note.id}?as=guest`, repository);
    expect(await screen.findByRole('heading', { name: /this link isn’t valid/i })).toBeInTheDocument();
  });

  it('requires the password', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed({ content: 'secret-ish' });
    await repository.updatePermissions(note.id, { password: 'opensesame' }, 'owner');
    renderApp(asGuest(note), repository);
    const input = await screen.findByLabelText('Password');
    await user.type(input, 'wrong{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('isn’t right');
    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'opensesame{Enter}');
    expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveValue('secret-ish');
  });

  it('reacts when the owner turns off access elsewhere', async () => {
    const { repository, note } = await seed();
    renderApp(asGuest(note), repository);
    await screen.findByRole('textbox', { name: 'Note' });
    await createTestRepository().updatePermissions(note.id, { mode: 'disabled' }, 'owner-tab');
    expect(await screen.findByRole('heading', { name: 'Link access is turned off' })).toBeInTheDocument();
  });
});

describe('note lifecycle', () => {
  it('shows not-found and deleted states', async () => {
    const view = renderApp('/n/doesnotexist1');
    expect(await screen.findByRole('heading', { name: 'Note not found' })).toBeInTheDocument();
    view.unmount();

    const { repository, note } = await seed();
    await repository.deleteNote(note.id);
    renderApp(`/n/${note.id}`, repository);
    expect(await screen.findByRole('heading', { name: 'This note was deleted' })).toBeInTheDocument();
  });

  it('shows a not-found page for unknown routes', async () => {
    renderApp('/nope/really');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('expires notes and lets the owner remove the expiration', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed({ content: 'temporary' });
    await repository.setExpiration(note.id, Date.now() - 1, 'owner');
    const view = renderApp(asGuest(note), repository);
    expect(await screen.findByRole('heading', { name: 'This note has expired' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove expiration' })).not.toBeInTheDocument();
    view.unmount();

    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Remove expiration' }));
    expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveValue('temporary');
  });

  it('sets an expiration from settings', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed();
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Note settings' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Expiration' }), '1h');
    await waitFor(async () => expect((await stored(repository, note.id)).expiresAt).toBeGreaterThan(Date.now()));
  });

  it('restores a previous version', async () => {
    const user = userEvent.setup();
    let now = 1_000;
    const repository = createTestRepository({ now: () => now });
    const note = await repository.createNote();
    await repository.updateNote(note.id, { content: 'draft one' }, 'seed');
    now += 120_000;
    await repository.updateNote(note.id, { content: 'draft two' }, 'seed');
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Note settings' }));
    await user.click(await screen.findByRole('button', { name: /restore version/i }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('draft one'));
  });

  it('deletes a note after confirmation', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed({ title: 'Old' });
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: 'Note settings' }));
    await user.click(screen.getByRole('button', { name: 'Delete note' }));
    const confirm = screen.getByRole('alertdialog', { name: /delete “old”/i });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(await repository.openNote(note.id, { key: null })).toMatchObject({ status: 'open' });

    await user.click(screen.getByRole('button', { name: 'Note settings' }));
    await user.click(screen.getByRole('button', { name: 'Delete note' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete note' }));
    expect(await screen.findByRole('heading', { level: 1, name: /open\. write\. share\./i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Note deleted');
    expect(await repository.openNote(note.id, { key: null })).toMatchObject({ status: 'deleted' });
  });
});

describe('collaboration demo', () => {
  it('types into the note as a clearly labelled demo participant', async () => {
    const user = userEvent.setup();
    const { repository, note } = await seed({ content: 'Mine' });
    renderApp(`/n/${note.id}`, repository);
    await user.click(await screen.findByRole('button', { name: /1 person here/i }));
    await user.click(screen.getByRole('switch', { name: 'Demo collaborator' }));
    expect(await screen.findByText('Simulated in this tab')).toBeInTheDocument();
    const content = screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement;
    await waitFor(() => expect(content.value).toMatch(/^Mine\nHi/), { timeout: 3_000 });
    await user.click(screen.getByRole('switch', { name: 'Demo collaborator' }));
    await act(() => new Promise((r) => setTimeout(r, 100)));
    const length = content.value.length;
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(content.value).toHaveLength(length);
  });
});
