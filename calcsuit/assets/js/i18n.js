/*!
 * CalcSuite Pro v1.0.0 - language packs
 *
 * Add a language in three steps:
 *   1. Add an entry here with a label and the category names.
 *   2. Add your language code to every label object in calculators.js
 *      (missing keys fall back to English, so partial packs are fine).
 *   3. Call CalcSuite.init({ lang: 'xx' }) or use the in-page language selector.
 *
 * Category keys: freelance, saas, ecommerce, finance
 */
(function () {
  'use strict';
  if (typeof CalcSuite === 'undefined') return;

  CalcSuite.addLanguage('en', {
    label: 'English',
    categories: {
      freelance: 'Freelancing & work',
      saas: 'SaaS & subscriptions',
      ecommerce: 'E-commerce & ads',
      finance: 'Finance & pricing'
    }
  });

  CalcSuite.addLanguage('ko', {
    label: '한국어',
    categories: {
      freelance: '프리랜서·업무',
      saas: 'SaaS·구독',
      ecommerce: '이커머스·광고',
      finance: '금융·가격'
    }
  });
})();
