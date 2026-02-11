module.exports = function handler(req, res) {
  res.status(200).json({ 
    service: "AttendIQ by Skilldora",
    status: "ok",
    version: "2.0.0"
  });
};
