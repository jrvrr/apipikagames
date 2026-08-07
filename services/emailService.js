import nodemailer from 'nodemailer';

// Configuración del transporter (servidor de correo)
const transporter = nodemailer.createTransport({
  service: 'gmail', // o el servicio que vayas a usar, como sendgrid, etc.
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS, // Contraseña de aplicación si usas Gmail
  },
});

export const enviarCorreoRecuperacion = async (correo, token) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
  const resetLink = `${frontendUrl}/reset-password?token=${token}`;

  const mailOptions = {
    from: `"PikaGames" <${process.env.EMAIL_USER}>`,
    to: correo,
    subject: 'Recuperación de Contraseña - PikaGames',
    html: `
      <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
        <h2 style="color: #ff6b6b;">PikaGames - Recuperación de contraseña</h2>
        <p>Has solicitado restablecer tu contraseña.</p>
        <p>Haz clic en el siguiente enlace para crear una nueva contraseña:</p>
        <a href="${resetLink}" style="display: inline-block; padding: 10px 20px; background-color: #ff6b6b; color: #fff; text-decoration: none; border-radius: 5px; margin: 10px 0;">
          Restablecer Contraseña
        </a>
        <p>Este enlace expirará en 1 hora.</p>
        <p>Si no solicitaste este cambio, puedes ignorar este correo.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="font-size: 12px; color: #999;">El equipo de PikaGames</p>
      </div>
    `,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('Correo de recuperación enviado:', info.messageId);
    return true;
  } catch (error) {
    console.error('Error enviando correo:', error);
    return false;
  }
};
