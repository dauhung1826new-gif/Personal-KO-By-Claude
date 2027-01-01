import test from 'node:test';import assert from 'node:assert/strict';
import {shrunkSize,jpegName,regionFrom,storedCopy} from '../preview/photo.js';
test('PHOTO01 shrinks the long side only when larger',()=>{assert.deepEqual(shrunkSize(3024,4032),[1650,2200]);assert.deepEqual(shrunkSize(800,600),[800,600]);});
test('PHOTO02 stored name becomes jpg',()=>{assert.equal(jpegName('IMG_2988.jpeg'),'IMG_2988.jpg');assert.equal(jpegName('trang sách'),'trang sách.jpg');});
test('PHOTO03 region works in any drag direction and ignores taps',()=>{const r=regionFrom({x:.9,y:.8},{x:.1,y:-.2});assert.deepEqual([r.x,r.y,+r.w.toFixed(2),r.h],[.1,0,.8,.8]);assert.equal(regionFrom({x:.5,y:.5},{x:.51,y:.5}),null);});
test('PHOTO04 small files and PDFs are kept as they are',async()=>{const a={file:{size:1000},info:{type:'image/jpeg'}},b={file:{size:9e6},info:{type:'application/pdf'}};assert.equal(await storedCopy(a),a);assert.equal(await storedCopy(b),b);});
