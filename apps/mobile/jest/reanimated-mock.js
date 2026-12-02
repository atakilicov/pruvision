// react-native-reanimated/mock: expo-router/testing-library's mock factory for
// react-native-reanimated loads it. Mapping it to reanimated.js itself would
// make that factory require its own module, so read the file past the mock.
module.exports = jest.requireActual('./reanimated.js');
