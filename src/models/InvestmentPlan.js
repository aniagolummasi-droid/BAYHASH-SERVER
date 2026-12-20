import mongoose from 'mongoose';
const schema=new mongoose.Schema({name:{type:String,required:true},description:String,minAmount:{type:mongoose.Schema.Types.Decimal128,required:true},maxAmount:{type:mongoose.Schema.Types.Decimal128,required:true},roiPercent:{type:mongoose.Schema.Types.Decimal128,required:true},durationHours:{type:Number,required:true},payoutIntervalHours:{type:Number,default:24},isActive:{type:Boolean,default:true}},{timestamps:true});
export default mongoose.model('InvestmentPlan',schema);
