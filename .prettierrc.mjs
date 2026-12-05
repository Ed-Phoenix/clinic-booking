// @ts-check

/** @type {import("prettier").Config} */
export default {
  singleQuote: true,
  printWidth: 100,
  // Order matters: the Tailwind plugin must be listed last.
  plugins: ['prettier-plugin-astro', 'prettier-plugin-tailwindcss'],
  // Lets the Tailwind plugin read the v4 CSS-first config to sort classes.
  tailwindStylesheet: './src/styles/global.css',
  overrides: [
    {
      files: '*.astro',
      options: { parser: 'astro' },
    },
  ],
};
