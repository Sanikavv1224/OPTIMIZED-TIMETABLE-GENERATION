const { ObjectId } = require('bson');

const id1 = new ObjectId('6ae4fbe16464075171f387e2');
const id2 = new ObjectId('6ae4fbe16464075171f387e4');

const correctIdOf = (x) => {
  if (x === null || x === undefined) return '';
  if (typeof x === 'object') {
    if (x._bsontype === 'ObjectID' || x.constructor?.name === 'ObjectId') {
      return x.toHexString ? x.toHexString() : String(x);
    }
    if (x._id !== undefined) return correctIdOf(x._id);
  }
  return String(x);
};

console.log('id1:', correctIdOf(id1));
console.log('id2:', correctIdOf(id2));
console.log('Equal?:', correctIdOf(id1) === correctIdOf(id2));
console.log('Document with _id:', correctIdOf({ _id: id1 }));
console.log('String id:', correctIdOf('6ae4fbe16464075171f387e2'));

