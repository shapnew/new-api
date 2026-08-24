package controller

import (
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func GetImage(c *gin.Context) {
	service.ServeGeneratedImage(c, c.Param("token"))
}
