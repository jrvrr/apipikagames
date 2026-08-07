import nodemailer from 'nodemailer';

export const enviarCorreoRecuperacion = async (correo, token) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
  const resetLink = `${frontendUrl}/reset-password?token=${token}`;

  // Si no hay credenciales, simular envío (útil para desarrollo)
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn("⚠️ EMAIL_USER o EMAIL_PASS no configurados en .env");
    console.warn(`[SIMULACIÓN] Correo enviado a ${correo} con enlace: ${resetLink}`);
    return true; 
  }

  // Configuración del transporter (servidor de correo)
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });

  const mailOptions = {
    from: `"PikaGames" <${process.env.EMAIL_USER}>`,
    to: correo,
    subject: 'Recuperación de Contraseña - PikaGames',
    html: `
      <div style="font-family: 'Arial Black', Impact, sans-serif; padding: 40px 20px; background-color: #f5f5f5; text-align: center;">
        <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; border: 4px solid #000000; border-radius: 16px; box-shadow: 6px 6px 0px #000000; padding: 30px; text-align: center;">
          <h2 style="color: #222222; font-size: 26px; text-transform: uppercase; margin-top: 0; letter-spacing: -1px;">
            PIKA<span style="color: #E60012;">GAMES</span>
          </h2>
          <h3 style="color: #222222; font-size: 20px; text-transform: uppercase; margin-top: -10px; margin-bottom: 25px;">
            RECUPERAR CONTRASEÑA
          </h3>
          
          <p style="color: #222222; font-family: Arial, sans-serif; font-size: 16px; font-weight: bold; margin-bottom: 30px;">
            ¿Olvidaste tu contraseña? No te preocupes, ¡puedes crear una nueva dando clic abajo!
          </p>
          
          <a href="${resetLink}" style="display: inline-block; padding: 15px 30px; background-color: #FFCC00; color: #222222; text-decoration: none; font-size: 16px; font-weight: 900; text-transform: uppercase; border: 3px solid #000000; border-radius: 50px; box-shadow: 4px 4px 0px #000000; letter-spacing: 1px;">
            NUEVA CONTRASEÑA
          </a>
          
          <p style="color: #555555; font-family: Arial, sans-serif; font-size: 13px; font-weight: bold; margin-top: 35px;">
            Este enlace expirará en 1 hora. Si no solicitaste este cambio, simplemente ignora este correo.
          </p>
          
          <hr style="border: none; border-top: 3px solid #000000; margin: 25px 0;" />
          
          <p style="color: #222222; font-size: 14px; margin: 0; text-transform: uppercase; font-weight: 900;">
            ⚡ EL EQUIPO DE PIKAGAMES ⚡
          </p>
        </div>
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
