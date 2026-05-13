
export interface NotificationPayload {
  studentName: string;
  parentEmail?: string;
  parentMobile?: string;
  date: string;
  logType: string;
}

export const notificationService = {
  sendAbsenceNotification: async (payload: NotificationPayload) => {
    const { studentName, parentEmail, parentMobile, date, logType } = payload;
    
    console.group(`🔔 Notification: ${studentName} is absent`);
    console.log(`Date: ${date}`);
    console.log(`Type: ${logType}`);
    
    if (parentEmail) {
      console.log(`✉️ Sending Email to: ${parentEmail}`);
      console.log(`Subject: Absence Alert - ${studentName}`);
      console.log(`Body: Dear Parent, your ward ${studentName} was marked absent for ${logType} attendance on ${date}.`);
    } else {
      console.warn(`⚠️ No email found for ${studentName}`);
    }
    
    if (parentMobile) {
      console.log(`📱 Sending SMS to: ${parentMobile}`);
      console.log(`Message: ${studentName} is absent for ${logType} on ${date}. Please check.`);
    } else {
      console.warn(`⚠️ No mobile number found for ${studentName}`);
    }
    
    console.groupEnd();
    
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500));
    
    return { success: true };
  }
};
