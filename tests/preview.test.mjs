import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeLorebook,lorebookFilename} from '../preview/shared.js';
import {makeLorebook as publicLorebook} from '../docs/lorebook.js';

test('preview lorebook uses only selected personas with requested activation and recursion settings',()=>{
  const all=[{name:'Mira',sheet:'  Original\r\n{{user}} <tag>원문</tag>  ',keywords:['MIRA','미라','별칭']},{name:'Hidden',sheet:'not selected',keywords:[]},{name:'서진',sheet:'Second',keywords:[]}];
  const book=JSON.parse(JSON.stringify(makeLorebook([all[2],all[0]],'선택 모음')));
  assert.equal(book.name,'선택 모음');assert.deepEqual(Object.values(book.entries).map(e=>e.comment),['서진','Mira']);
  assert.deepEqual(book.entries[1].key,['Mira','미라','별칭']);assert.equal(book.entries[1].content,all[0].sheet);
  for(const entry of Object.values(book.entries)){
    assert.equal(entry.position,0);assert.equal(entry.constant,false);assert.equal(entry.vectorized,false);assert.equal(entry.disable,false);
    assert.equal(entry.caseSensitive,false);assert.equal(entry.matchWholeWords,false);
    assert.equal(entry.excludeRecursion,true);assert.equal(entry.preventRecursion,true);assert.equal(entry.delayUntilRecursion,0);
  }
  assert.equal(Object.keys(book.entries).length,2);assert.doesNotMatch(JSON.stringify(book),/not selected/);
});
test('preview exporter rejects empty selections and empty originals and supports safe filenames',()=>{
  assert.throws(()=>makeLorebook([]));assert.throws(()=>makeLorebook([{name:'Name',sheet:' '}]))
  assert.equal(lorebookFilename('모음.json'),'모음.json');assert.equal(lorebookFilename('CON'),'_CON.json');
});
test('GitHub public page and protected preview export identical lorebooks',()=>{
  const selected=[{name:'수정한 전체 이름',keywords:['별칭','Alias'],sheet:'Original\n{{user}}'}];
  assert.deepEqual(publicLorebook(selected,'책'),makeLorebook(selected,'책'));
});
