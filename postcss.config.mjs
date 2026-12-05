import smartbillMathEngine from './scripts/postcss-math-engine.mjs';

const config = {
  plugins: [
    "@tailwindcss/postcss",
    smartbillMathEngine({ log: process.env.SMARTBILL_MATH_LOG === '1' }),
  ],
};

export default config;
