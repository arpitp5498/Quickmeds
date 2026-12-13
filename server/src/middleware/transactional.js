const mongoose = require('mongoose');
const { AsyncLocalStorage } = require('node:async_hooks');

mongoose.set('transactionAsyncLocalStorage', true);
const pendingEffects = new AsyncLocalStorage();

function afterCommit(effect) {
  const effects = pendingEffects.getStore();
  if (effects) effects.push(effect);
  else effect();
}

async function runTransaction(work) {
  const committed = await mongoose.connection.transaction(async () => {
    const effects = [];
    const value = await pendingEffects.run(effects, work);
    return { value, effects };
  });
  for (const effect of committed.effects) effect();
  return committed.value;
}

// Mongoose propagates the session to queries and saves in this async context.
// Delay the HTTP response and realtime messages until the successful attempt commits.
function transactional(handler, { retryDuplicate = false } = {}) {
  return async (req, res, next) => {
    try {
      const execute = () => mongoose.connection.transaction(async () => {
        const effects = [];
        const reply = {
          status(code) { this.code = code; return this; },
          json(body) { return { code: this.code, body, effects }; }
        };
        return pendingEffects.run(effects, () => handler(req, reply, err => { throw err; }));
      });
      let result;
      try { result = await execute(); }
      catch (err) {
        // A competing initial insert may commit before this transaction. Reread
        // once in a fresh transaction; unique indexes still enforce identity.
        if (!retryDuplicate || err.code !== 11000) throw err;
        result = await execute();
      }
      for (const effect of result.effects) effect();
      return res.status(result.code).json(result.body);
    } catch (err) { return next(err); }
  };
}
module.exports = { transactional, afterCommit, runTransaction };
