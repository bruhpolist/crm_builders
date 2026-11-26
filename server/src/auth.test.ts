import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword,verifyPassword,canAccess } from "./auth";
test('password hashes are salted and verify exact passwords',()=>{const a=hashPassword('admin'),b=hashPassword('admin');assert.notEqual(a,b);assert.ok(verifyPassword('admin',a));assert.equal(verifyPassword('Admin',a),false)});
test('role policy protects financial data and destructive actions on the server',()=>{
 for(const [method,url] of [['GET','/api/report'],['GET','/api/cashflow'],['GET','/api/history'],['POST','/api/assistant'],['POST','/api/payments'],['DELETE','/api/projects/p1']])assert.equal(canAccess('logist',method,url),false);
 assert.equal(canAccess('logist','GET','/api/bootstrap'),true);assert.equal(canAccess('logist','PATCH','/api/projects/p1'),true);assert.equal(canAccess('logist','POST','/api/projects/p1/files'),true);assert.equal(canAccess('financier','POST','/api/payments'),true);assert.equal(canAccess('financier','DELETE','/api/projects/p1'),false);assert.equal(canAccess('admin','DELETE','/api/projects/p1'),true);
});
