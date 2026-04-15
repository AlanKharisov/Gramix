// src/visionService.js
export const analyzeFoodImage = async (imageBase64) => {
  try {
    // Видаляємо префікс (data:image/jpeg;base64,)
    const base64Data = imageBase64.split(',')[1] || imageBase64;
    
    // ВАШ КЛЮЧ (той самий, що ви отримали)
    const API_KEY = 'AIzaSyBrBjb89zm7Ykc04RZ_lct6L4TpB3fJozE'; // ваш ключ
    
    const response = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${API_KEY}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              image: {
                content: base64Data
              },
              features: [
                {
                  type: 'LABEL_DETECTION',
                  maxResults: 10
                }
              ]
            }
          ]
        })
      }
    );

    const data = await response.json();
    
    if (data.responses && data.responses[0].labelAnnotations) {
      const labels = data.responses[0].labelAnnotations;
      
      // Шукаємо їжу
      const foodLabels = labels.filter(label => 
        label.description.match(/food|pasta|chicken|salad|rice|meat|vegetable|fruit|bread|soup|pizza|burger|fish|egg|cheese/i)
      );
      
      return {
        success: true,
        name: foodLabels[0]?.description || labels[0]?.description || 'Їжа',
        confidence: foodLabels[0]?.score || labels[0]?.score || 0
      };
    }
    
    return {
      success: false,
      error: 'Не вдалося розпізнати зображення'
    };
    
  } catch (error) {
    console.error('Vision API error:', error);
    return {
      success: false,
      error: error.message
    };
  }
};