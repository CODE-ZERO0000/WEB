/**
 * Payload builder for MLBB account checker
 * Translated from upass.py _make_payload and related functions
 */

const crypto = require('crypto');

function md5(t) {
  return crypto.createHash('md5').update(t).digest('hex');
}

const FETCH_HEADERS = {
  "Content-Type": "application/json",
  "Accept": "application/json, text/plain, */*",
  "X-Requested-With": "com.mobile.legends",
  "Referer": "https://mtacc.moba5v5.com/v3.0/inapp/login-new",
  "Origin": "https://mtacc.moba5v5.com",
};

/**
 * Build login payload with sign
 * @param {string} email - Account email
 * @param {string} password - Account password
 * @returns {Object} Payload object
 */
function makePayload(email, password) {
  const h = md5(password);
  const p = {
    account: email,
    md5pwd: h,
    country: "in"
  };
  // Sort keys and build sign string
  const sortedKeys = Object.keys(p).sort();
  const signString = sortedKeys.map(k => k + "=" + p[k]).join("&") + "&op=new_login_pwd";
  const sign = md5(signString);
  return {
    op: "new_login_pwd",
    sign: sign,
    params: p,
    lang: "en"
  };
}

/**
 * Dummy payload for WAF warming
 * @returns {Object} Dummy payload
 */
function dummyPayload() {
  return makePayload("waf_probe@example.com", "000000");
}

module.exports = {
  makePayload,
  dummyPayload
};