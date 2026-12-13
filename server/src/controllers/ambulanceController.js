const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

exports.requestAmbulance = async (req, res, next) => {
  try {
    throw new ApiError(503, 'Ambulance booking is unavailable on QuickMeds. No ambulance has been dispatched. Call 112 for emergency assistance.');
  } catch (error) {
    next(error);
  }
};

exports.getHelplines = async (req, res, next) => {
  try {
    const helplines = [
      { name: 'National Emergency Number', number: '112' },
      { name: 'Ambulance', number: '102' },
      { name: 'Police', number: '100' },
      { name: 'Fire', number: '101' },
      { name: 'Women Helpline', number: '1091' }
    ];
    return ApiResponse.success(res, helplines);
  } catch (error) {
    next(error);
  }
};
