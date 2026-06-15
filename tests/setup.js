global.chrome = {
  storage: {
    sync: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((_data, cb) => cb && cb()),
    },
    onChanged: { addListener: jest.fn() },
    local: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((_data, cb) => cb && cb()),
      remove: jest.fn((_keys, cb) => cb && cb()),
    },
  },
  runtime: {
    onMessage: { addListener: jest.fn() },
  },
};

// jsdom does not implement URL.createObjectURL / revokeObjectURL
if (typeof URL.createObjectURL === 'undefined') {
  URL.createObjectURL = () => '';
}
if (typeof URL.revokeObjectURL === 'undefined') {
  URL.revokeObjectURL = () => {};
}
