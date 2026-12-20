import mongoose from 'mongoose';

const userProfileSchema = new mongoose.Schema(
  {
    user_id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    age: { type: Number, required: true, min: 13, max: 120 },
    gender: { type: String, required: true, enum: ['woman', 'man', 'non_binary', 'prefer_not_to_say'] },
    department: { type: String, required: true, enum: ['network', 'identity', 'endpoint', 'business_apps'] },
    role: { type: String, required: true, enum: ['user', 'worker', 'admin'], default: 'user' },
    completed_at: { type: Date, required: true, default: Date.now },
  },
  { collection: 'user_profiles', versionKey: false }
);

export const UserProfile = mongoose.model('UserProfile', userProfileSchema);
