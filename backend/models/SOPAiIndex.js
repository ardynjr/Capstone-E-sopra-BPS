const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const SOPAiIndex = sequelize.define('SOPAiIndex', {
  id: {
    type: DataTypes.STRING(36),
    primaryKey: true,
    defaultValue: () => require('uuid').v4(),
  },
  sop_id: {
    type: DataTypes.STRING(36),
    allowNull: false,
    unique: true,
  },
  content_hash: {
    type: DataTypes.STRING(64),
    allowNull: false,
  },
  extracted_text: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
  },
  summary: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
  },
  embedding: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  embedding_model: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  last_indexed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'sop_ai_indexes',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  charset: 'utf8mb4',
  collate: 'utf8mb4_unicode_ci',
});

module.exports = SOPAiIndex;
