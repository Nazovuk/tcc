module.exports = {
  root: true,
  env: {
    browser: true,
    node: true,
    es2022: true
  },
  parser: "@babel/eslint-parser",
  parserOptions: {
    requireConfigFile: false,
    babelOptions: {
      presets: ["@babel/preset-react", "@babel/preset-typescript"]
    }
  },
  plugins: ["react-hooks"],
  rules: {
    "no-debugger": "error",
    "no-dupe-else-if": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "react-hooks/rules-of-hooks": "error"
  }
};
