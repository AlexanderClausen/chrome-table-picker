global.chrome = {
  storage: {
    sync: {
      get: jest.fn((keys, cb) => cb({})),
      set: jest.fn((_data, cb) => cb && cb()),
    },
  },
};
