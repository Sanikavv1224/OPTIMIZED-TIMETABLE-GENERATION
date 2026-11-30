const { ObjectId } = require('bson');

const idOf = (x) => {
  if (x === null || x === undefined) return '';
  if (typeof x === 'object') {
    if (typeof x.toHexString === 'function') {
      return x.toHexString();
    }
    if (x._bsontype === 'ObjectID' || x.constructor?.name === 'ObjectId') {
      return x.toString();
    }
    if (x._id !== undefined && x._id !== null) {
      return idOf(x._id);
    }
    if (typeof x.id === 'string') {
      return x.id;
    }
  }
  return String(x);
};

const id1 = new ObjectId('6ae4fbe16464075171f387e2');
const id2 = new ObjectId('6ae4fbe16464075171f387e4');

console.log('id1:', idOf(id1));
console.log('id2:', idOf(id2));
console.log('id1 === id2?:', idOf(id1) === idOf(id2));
console.log('Populated doc { _id: id1 }:', idOf({ _id: id1 }));
console.log('Deeply populated doc { _id: { _id: id1 } }:', idOf({ _id: { _id: id1 } }));
console.log('String id:', idOf('6ae4fbe16464075171f387e2'));
console.log('Null:', JSON.stringify(idOf(null)));
console.log('Undefined:', JSON.stringify(idOf(undefined)));
console.log('Plain obj with string id { id: "sec-1" }:', idOf({ id: 'sec-1' }));
console.log('Matches between ObjectId and hex string:', idOf(id1) === '6ae4fbe16464075171f387e2');
console.log('Matches between populated doc and hex string:', idOf({ _id: id1 }) === '6ae4fbe16464075171f387e2');

