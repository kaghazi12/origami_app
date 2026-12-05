/**
 * The Backend interface the pages use (src/store/backend.ts), on its local implementation
 * (localBackend.ts over db.ts): what a design carries (author, counts, remix title), paging, the
 * draft list, likes and follows as sets, and comment undo. The same behaviour is expected of the
 * Supabase backend (checked against the database by supabase/tests and by hand).
 */
import { describe, expect, it } from 'vitest';
import { Db, type StorageLike } from '../../src/store/db';
import { LocalBackend } from '../../src/store/localBackend';
import { StoreError } from '../../src/store/schema';

function memory(): StorageLike {
  const map = new Map<string, string>();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

let clock = 5_000_000;
const make = () => new LocalBackend(new Db({ storage: memory(), now: () => clock++, resolveBundled: (id) => ({ bundled: id }) }));
const file = { format: 'origami-design', version: 1, meta: { id: 'x', title: 'x' }, paper: { width: 1, height: 1 }, steps: [] };

describe('LocalBackend', () => {
  it('designs carry their author and counts, and lists come in pages', async () => {
    const b = make();
    const ana = await b.signUp({ handle: 'ana', name: 'Ana', color: '#b8232f' });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const d = await b.createDesign({ kind: 'steps', title: `Model ${i}`, source: { type: 'inline', data: file }, size: 1 });
      await b.publish(d.id);
      ids.push(d.id);
    }
    const first = await b.designs({ sort: 'new' }, null, 2);
    expect(first.items.map((d) => d.title)).toEqual(['Model 4', 'Model 3']);
    expect(first.next).not.toBeNull();
    const second = await b.designs({ sort: 'new' }, first.next, 2);
    expect(second.items.map((d) => d.title)).toEqual(['Model 2', 'Model 1']);
    const last = await b.designs({ sort: 'new' }, second.next, 2);
    expect(last.items).toHaveLength(1);
    expect(last.next).toBeNull();
    expect(first.items[0].author?.id).toBe(ana.id);

    await b.setLike(ids[0], true);
    await b.setLike(ids[0], true); // twice is still one like
    await b.addComment(ids[0], 'Nice');
    const d = (await b.design(ids[0]))!;
    expect(d.likeCount).toBe(1);
    expect(d.commentCount).toBe(1);
    expect([...(await b.myLikes())]).toEqual([ids[0]]);
    expect((await b.profile('ana'))!.designCount).toBe(5);
  });

  it('drafts only for their author; remixes carry the original title', async () => {
    const b = make();
    const ana = await b.signUp({ handle: 'ana', name: 'Ana', color: '#b8232f' });
    const pub = await b.createDesign({ kind: 'steps', title: 'Crane', source: { type: 'inline', data: file }, size: 1 });
    await b.publish(pub.id);
    await b.createDesign({ kind: 'steps', title: 'Work in progress', source: { type: 'inline', data: file } });
    const drafts = await b.designs({ authorId: ana.id, draftsOnly: true });
    expect(drafts.items.map((d) => d.title)).toEqual(['Work in progress']);
    const ben = await b.signUp({ handle: 'ben', name: 'Ben', color: '#2f56c8' });
    expect((await b.designs({ authorId: ana.id, draftsOnly: true })).items).toHaveLength(0);
    const copy = await b.remix(pub.id);
    expect(copy.remixOfTitle).toBe('Crane');
    expect(copy.author?.id).toBe(ben.id);
    expect((await b.designs({ remixOf: pub.id })).items).toHaveLength(0); // still a draft
    await b.publish(copy.id);
    expect((await b.designs({ remixOf: pub.id })).items.map((d) => d.id)).toEqual([copy.id]);
  });

  it('follows are a set; comments can be deleted and brought back', async () => {
    const b = make();
    const ana = await b.signUp({ handle: 'ana', name: 'Ana', color: '#b8232f' });
    const d = await b.createDesign({ kind: 'steps', title: 'Crane', source: { type: 'inline', data: file }, size: 1 });
    await b.publish(d.id);
    await b.signUp({ handle: 'ben', name: 'Ben', color: '#2f56c8' });
    await b.setFollow(ana.id, true);
    expect([...(await b.myFollows())]).toEqual([ana.id]);
    const c = await b.addComment(d.id, 'Lovely');
    await b.deleteComment(c.id);
    expect(await b.comments(d.id)).toHaveLength(0);
    await b.restoreComment(c.id);
    expect((await b.comments(d.id)).map((x) => x.text)).toEqual(['Lovely']);
    await expect(b.restoreComment('nope')).rejects.toBeInstanceOf(StoreError);
    await expect(b.changePassword('whatever1')).rejects.toBeInstanceOf(StoreError);
  });
});
